package com.tarzoshub.repository;

import com.tarzoshub.entity.Cart;
import com.tarzoshub.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface CartRepository extends JpaRepository<Cart, Long> {
    Optional<Cart> findByUser(User user);
}
