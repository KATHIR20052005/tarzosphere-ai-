package com.tarzoshub.repository;

import com.tarzoshub.entity.CartItem;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface CartItemRepository extends JpaRepository<CartItem, Long> {
    Optional<CartItem> findByCart_IdAndProduct_IdAndVariantColor(Long cartId, Long productId, String variantColor);
}
