package com.tarzoshub.controller;

import com.tarzoshub.entity.*;
import com.tarzoshub.repository.CartRepository;
import com.tarzoshub.repository.OrderRepository;
import com.tarzoshub.repository.ProductRepository;
import com.tarzoshub.repository.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/orders")
public class OrderController {
    private final OrderRepository orderRepository;
    private final CartRepository cartRepository;
    private final ProductRepository productRepository;
    private final UserRepository userRepository;

    public OrderController(
        OrderRepository orderRepository,
        CartRepository cartRepository,
        ProductRepository productRepository,
        UserRepository userRepository
    ) {
        this.orderRepository = orderRepository;
        this.cartRepository = cartRepository;
        this.productRepository = productRepository;
        this.userRepository = userRepository;
    }

    public record CheckoutRequest(
        @NotBlank String fullName,
        @NotBlank @Email String email,
        @NotBlank String phone,
        @NotBlank String address,
        @NotBlank String city,
        @NotBlank String state,
        @NotBlank String pincode,
        @NotBlank String paymentMethod
    ) {}

    @GetMapping
    public List<Order> myOrders(Authentication auth) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        return orderRepository.findByUser_IdOrderByCreatedAtDesc(user.getId());
    }

    @PostMapping
    @Transactional
    public ResponseEntity<?> placeOrder(Authentication auth, @Valid @RequestBody CheckoutRequest req) {
        User user = userRepository.findByEmailIgnoreCase(auth.getName()).orElseThrow();
        Cart cart = cartRepository.findByUser(user).orElse(null);
        if (cart == null || cart.getItems().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Cart is empty."));
        }

        Order order = new Order();
        order.setOrderRef("TH-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
        order.setUser(user);
        order.setStatus(Order.OrderStatus.PENDING);
        order.setPaymentMethod(req.paymentMethod().trim());
        order.setPaymentStatus(
            req.paymentMethod().equalsIgnoreCase("COD")
                ? Order.PaymentStatus.COD
                : Order.PaymentStatus.SANDBOX_PAID
        );
        order.setShipFullName(req.fullName().trim());
        order.setShipEmail(req.email().trim());
        order.setShipPhone(req.phone().trim());
        order.setShipAddress(req.address().trim());
        order.setShipCity(req.city().trim());
        order.setShipState(req.state().trim());
        order.setShipPincode(req.pincode().trim());

        BigDecimal subtotal = BigDecimal.ZERO;
        for (CartItem ci : cart.getItems()) {
            Product product = ci.getProduct();
            if (product.getStockCount() < ci.getQuantity()) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Insufficient stock for " + product.getTitle()));
            }
            product.setStockCount(product.getStockCount() - ci.getQuantity());
            productRepository.save(product);

            OrderItem oi = new OrderItem();
            oi.setOrder(order);
            oi.setProduct(product);
            oi.setProductTitle(product.getTitle());
            oi.setVariantColor(ci.getVariantColor());
            oi.setQuantity(ci.getQuantity());
            oi.setUnitPrice(product.getPrice());
            order.getItems().add(oi);
            subtotal = subtotal.add(product.getPrice().multiply(BigDecimal.valueOf(ci.getQuantity())));
        }

        BigDecimal shipping = subtotal.compareTo(BigDecimal.valueOf(25)) >= 0 ? BigDecimal.ZERO : BigDecimal.valueOf(2);
        order.setSubtotalAmount(subtotal);
        order.setShippingAmount(shipping);
        order.setTotalAmount(subtotal.add(shipping));

        Order saved = orderRepository.save(order);
        cart.getItems().clear();
        cartRepository.save(cart);

        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }
}
