package com.tarzoshub.controller;

import com.tarzoshub.entity.Category;
import com.tarzoshub.entity.Order;
import com.tarzoshub.entity.Product;
import com.tarzoshub.repository.CategoryRepository;
import com.tarzoshub.repository.OrderRepository;
import com.tarzoshub.repository.ProductRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminController {
    private final ProductRepository productRepository;
    private final CategoryRepository categoryRepository;
    private final OrderRepository orderRepository;

    public AdminController(
        ProductRepository productRepository,
        CategoryRepository categoryRepository,
        OrderRepository orderRepository
    ) {
        this.productRepository = productRepository;
        this.categoryRepository = categoryRepository;
        this.orderRepository = orderRepository;
    }

    public record ProductUpsertRequest(
        @NotBlank String title,
        @NotBlank String description,
        String seoTitle,
        @NotNull @DecimalMin("0.01") BigDecimal price,
        @NotNull @Min(0) Integer stockCount,
        String imageUrl,
        @NotNull Long categoryId
    ) {}

    public record CategoryRequest(@NotBlank String name, String description) {}
    public record StatusRequest(@NotNull Order.OrderStatus status) {}

    @PostMapping("/products")
    public ResponseEntity<?> createProduct(@Valid @RequestBody ProductUpsertRequest req) {
        Category category = categoryRepository.findById(req.categoryId()).orElse(null);
        if (category == null) return ResponseEntity.badRequest().body(Map.of("error", "Category not found."));
        Product p = new Product();
        p.setTitle(req.title().trim());
        p.setDescription(req.description().trim());
        p.setSeoTitle(req.seoTitle());
        p.setPrice(req.price());
        p.setStockCount(req.stockCount());
        p.setImageUrl(req.imageUrl());
        p.setCategory(category);
        return ResponseEntity.status(HttpStatus.CREATED).body(productRepository.save(p));
    }

    @PutMapping("/products/{id}")
    public ResponseEntity<?> updateProduct(@PathVariable Long id, @Valid @RequestBody ProductUpsertRequest req) {
        Product p = productRepository.findById(id).orElse(null);
        if (p == null) return ResponseEntity.notFound().build();
        Category category = categoryRepository.findById(req.categoryId()).orElse(null);
        if (category == null) return ResponseEntity.badRequest().body(Map.of("error", "Category not found."));
        p.setTitle(req.title().trim());
        p.setDescription(req.description().trim());
        p.setSeoTitle(req.seoTitle());
        p.setPrice(req.price());
        p.setStockCount(req.stockCount());
        p.setImageUrl(req.imageUrl());
        p.setCategory(category);
        return ResponseEntity.ok(productRepository.save(p));
    }

    @DeleteMapping("/products/{id}")
    public ResponseEntity<?> deleteProduct(@PathVariable Long id) {
        if (!productRepository.existsById(id)) return ResponseEntity.notFound().build();
        productRepository.deleteById(id);
        return ResponseEntity.ok(Map.of("status", "deleted"));
    }

    @PostMapping("/categories")
    public ResponseEntity<?> createCategory(@Valid @RequestBody CategoryRequest req) {
        String slug = req.name().toLowerCase().trim().replaceAll("[^a-z0-9]+", "-").replaceAll("^-|-$", "");
        if (categoryRepository.existsBySlugIgnoreCase(slug)) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "Category already exists."));
        }
        Category c = new Category();
        c.setName(req.name().trim());
        c.setSlug(slug);
        c.setDescription(req.description());
        return ResponseEntity.status(HttpStatus.CREATED).body(categoryRepository.save(c));
    }

    @GetMapping("/orders")
    public List<Order> allOrders() {
        return orderRepository.findAllByOrderByCreatedAtDesc();
    }

    @PatchMapping("/orders/{orderRef}/status")
    public ResponseEntity<?> updateOrderStatus(@PathVariable String orderRef, @Valid @RequestBody StatusRequest req) {
        Order order = orderRepository.findByOrderRef(orderRef).orElse(null);
        if (order == null) return ResponseEntity.notFound().build();
        order.setStatus(req.status());
        return ResponseEntity.ok(orderRepository.save(order));
    }
}
