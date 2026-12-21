package com.tarzoshub.controller;

import com.tarzoshub.entity.Cart;
import com.tarzoshub.entity.CartItem;
import com.tarzoshub.entity.Product;
import com.tarzoshub.entity.User;
import com.tarzoshub.repository.CartItemRepository;
import com.tarzoshub.repository.CartRepository;
import com.tarzoshub.repository.ProductRepository;
import com.tarzoshub.repository.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/cart")
public class CartController {
    private final CartRepository cartRepository;
    private final CartItemRepository cartItemRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;

    public CartController(
        CartRepository cartRepository,
        CartItemRepository cartItemRepository,
        ProductRepository productRepository,
        UserRepository userRepository
    ) {
        this.cartRepository = cartRepository;
        this.cartItemRepository = cartItemRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
    }

    public record CartItemRequest(
        @NotNull Long productId,
        String variantColor,
        @NotNull @Min(1) Integer quantity
    ) {}

    private Cart getOrCreateCart(Authentication auth) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        return cartRepository.findByUser(user).orElseGet(() -> {
            Cart c = new Cart();
            c.setUser(user);
            return cartRepository.save(c);
        });
    }

    @GetMapping
    public Cart getCart(Authentication auth) {
        return getOrCreateCart(auth);
    }

    @PostMapping("/items")
    @Transactional
    public ResponseEntity<?> addItem(Authentication auth, @Valid @RequestBody CartItemRequest req) {
        Cart cart = getOrCreateCart(auth);
        Product product = productRepository.findById(req.productId()).orElse(null);
        if (product == null || !product.getActive()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Product not found."));
        }
        String color = req.variantColor() == null ? "" : req.variantColor().trim();
        CartItem item = cartItemRepository
            .findByCart_IdAndProduct_IdAndVariantColor(cart.getId(), product.getId(), color)
            .orElseGet(() -> {
                CartItem ci = new CartItem();
                ci.setCart(cart);
                ci.setProduct(product);
                ci.setVariantColor(color);
                ci.setQuantity(0);
                ci.setUnitPrice(product.getPrice());
                return ci;
            });
        item.setQuantity(item.getQuantity() + req.quantity());
        item.setUnitPrice(product.getPrice());
        cartItemRepository.save(item);
        return ResponseEntity.ok(cartRepository.findById(cart.getId()).orElse(cart));
    }

    @DeleteMapping("/items/{itemId}")
    @Transactional
    public ResponseEntity<?> removeItem(Authentication auth, @PathVariable Long itemId) {
        Cart cart = getOrCreateCart(auth);
        cart.getItems().removeIf(i -> i.getId().equals(itemId));
        return ResponseEntity.ok(cartRepository.save(cart));
    }
}
