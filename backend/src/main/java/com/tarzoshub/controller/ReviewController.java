package com.tarzoshub.controller;

import com.tarzoshub.entity.Product;
import com.tarzoshub.entity.Review;
import com.tarzoshub.entity.User;
import com.tarzoshub.repository.ProductRepository;
import com.tarzoshub.repository.ReviewRepository;
import com.tarzoshub.repository.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/reviews")
public class ReviewController {
    private final ReviewRepository reviewRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;

    public ReviewController(
        ReviewRepository reviewRepository,
        ProductRepository productRepository,
        UserRepository userRepository
    ) {
        this.reviewRepository = reviewRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
    }

    public record ReviewRequest(
        @Min(1) @Max(5) int rating,
        @NotBlank @Size(min = 5, max = 1000) String comment
    ) {}

    @GetMapping("/product/{productId}")
    public List<Review> getProductReviews(@PathVariable Long productId) {
        return reviewRepository.findByProduct_IdOrderByCreatedAtDesc(productId);
    }

    @PostMapping("/product/{productId}")
    @Transactional
    public ResponseEntity<?> addReview(
        Authentication auth,
        @PathVariable Long productId,
        @Valid @RequestBody ReviewRequest req
    ) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        Product product = productRepository.findById(productId).orElse(null);
        if (product == null) {
            return ResponseEntity.notFound().build();
        }

        Review review = new Review();
        review.setProduct(product);
        review.setUser(user);
        review.setRating(req.rating());
        review.setComment(req.comment().trim());
        Review saved = reviewRepository.save(review);

        List<Review> all = reviewRepository.findByProduct_IdOrderByCreatedAtDesc(productId);
        double avg = all.stream().mapToInt(Review::getRating).average().orElse(0.0);
        product.setRatingAvg(BigDecimal.valueOf(avg).setScale(2, RoundingMode.HALF_UP));
        product.setRatingCount(all.size());
        productRepository.save(product);

        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }

    @DeleteMapping("/{reviewId}")
    public ResponseEntity<?> deleteReview(Authentication auth, @PathVariable Long reviewId) {
        Review review = reviewRepository.findById(reviewId).orElse(null);
        if (review == null) return ResponseEntity.notFound().build();
        boolean isAdmin = auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals("ROLE_ADMIN"));
        if (!review.getUser().getEmail().equalsIgnoreCase(auth.getName()) && !isAdmin) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", "Not authorized to delete this review."));
        }
        reviewRepository.delete(review);
        return ResponseEntity.ok(Map.of("status", "deleted"));
    }
}
