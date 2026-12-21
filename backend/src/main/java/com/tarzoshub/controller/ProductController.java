package com.tarzoshub.controller;

import com.tarzoshub.entity.Product;
import com.tarzoshub.repository.ProductRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class ProductController {
    private final ProductRepository productRepository;

    public ProductController(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of("status", "ok", "service", "tarzoshub-ai-backend");
    }

    @GetMapping("/products")
    public List<Product> listProducts(
        @RequestParam(required = false) String query,
        @RequestParam(required = false) String category,
        @RequestParam(required = false) BigDecimal maxPrice
    ) {
        String cleanQuery = (query == null || query.isBlank()) ? null : query.trim();
        String cleanCat = (category == null || category.isBlank() || category.equalsIgnoreCase("all")) ? null : category.trim();
        if (cleanQuery == null && cleanCat == null && maxPrice == null) {
            return productRepository.findByActiveTrue();
        }
        return productRepository.searchProducts(cleanQuery, cleanCat, maxPrice);
    }

    @GetMapping("/products/{id}")
    public ResponseEntity<Product> getProduct(@PathVariable Long id) {
        return productRepository.findById(id)
            .filter(Product::getActive)
            .map(ResponseEntity::ok)
            .orElse(ResponseEntity.notFound().build());
    }
}
