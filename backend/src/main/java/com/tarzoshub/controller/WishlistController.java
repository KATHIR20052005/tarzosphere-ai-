package com.tarzoshub.controller;

import com.tarzoshub.entity.Product;
import com.tarzoshub.entity.User;
import com.tarzoshub.entity.WishlistItem;
import com.tarzoshub.repository.ProductRepository;
import com.tarzoshub.repository.UserRepository;
import com.tarzoshub.repository.WishlistRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/wishlist")
public class WishlistController {
    private final WishlistRepository wishlistRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;

    public WishlistController(
        WishlistRepository wishlistRepository,
        ProductRepository productRepository,
        UserRepository userRepository
    ) {
        this.wishlistRepository = wishlistRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
    }

    @GetMapping
    public List<WishlistItem> getWishlist(Authentication auth) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        return wishlistRepository.findByUser_IdOrderByCreatedAtDesc(user.getId());
    }

    @PostMapping("/{productId}")
    public ResponseEntity<?> add(Authentication auth, @PathVariable Long productId) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null) {
            return ResponseEntity.notFound().build();
        }
        return wishlistRepository.findByUser_IdAndProduct_Id(user.getId(), productId)
            .map(ResponseEntity::ok)
            .orElseGet(() -> {
                WishlistItem item = new WishlistItem();
                item.setUser(user);
                item.setProduct(product);
                return ResponseEntity.ok(wishlistRepository.save(item));
            });
    }

    @DeleteMapping("/{productId}")
    @Transactional
    public Map<String, String> remove(Authentication auth, @PathVariable Long productId) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        wishlistRepository.deleteByUser_IdAndProduct_Id(user.getId(), productId);
        return Map.of("status", "removed");
    }
}
