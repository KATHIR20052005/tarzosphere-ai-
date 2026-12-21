package com.tarzoshub.controller;

import com.tarzoshub.entity.BrowsingHistory;
import com.tarzoshub.entity.Product;
import com.tarzoshub.entity.User;
import com.tarzoshub.repository.BrowsingHistoryRepository;
import com.tarzoshub.repository.ProductRepository;
import com.tarzoshub.repository.UserRepository;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/history")
public class HistoryController {
    private final BrowsingHistoryRepository historyRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;

    public HistoryController(
        BrowsingHistoryRepository historyRepository,
        ProductRepository productRepository,
        UserRepository userRepository
    ) {
        this.historyRepository = historyRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
    }

    @GetMapping
    public List<BrowsingHistory> getRecent(Authentication auth) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        return historyRepository.findTop20ByUser_IdOrderByLastViewedAtDesc(user.getId());
    }

    @PostMapping("/{productId}")
    public ResponseEntity<?> recordView(Authentication auth, @PathVariable Long productId) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null) return ResponseEntity.notFound().build();

        BrowsingHistory entry = historyRepository.findByUser_IdAndProduct_Id(user.getId(), productId)
            .orElseGet(() -> {
                BrowsingHistory h = new BrowsingHistory();
                h.setUser(user);
                h.setProduct(product);
                h.setViewCount(0);
                return h;
            });
        entry.setViewCount(entry.getViewCount() + 1);
        entry.setLastViewedAt(Instant.now());
        return ResponseEntity.ok(historyRepository.save(entry));
    }
}
