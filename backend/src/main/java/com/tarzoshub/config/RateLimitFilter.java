package com.tarzoshub.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Component
public class RateLimitFilter extends OncePerRequestFilter {
    private final int maxAiRequestsPerMinute;
    private final Map<String, Deque<Long>> requestLogs = new ConcurrentHashMap<>();

    public RateLimitFilter(@Value("${app.rate-limit.ai-requests-per-minute:20}") int maxAiRequestsPerMinute) {
        this.maxAiRequestsPerMinute = maxAiRequestsPerMinute;
    }

    @Override
    protected void doFilterInternal(
        HttpServletRequest request,
        HttpServletResponse response,
        FilterChain filterChain
    ) throws ServletException, IOException {
        String path = request.getRequestURI();
        if (path != null && path.startsWith("/api/ai/")) {
            String key = request.getRemoteAddr() + ":" + path;
            long now = System.currentTimeMillis();
            long windowStart = now - 60_000L;

            Deque<Long> timestamps = requestLogs.computeIfAbsent(key, k -> new ArrayDeque<>());
            synchronized (timestamps) {
                while (!timestamps.isEmpty() && timestamps.peekFirst() < windowStart) {
                    timestamps.pollFirst();
                }
                if (timestamps.size() >= maxAiRequestsPerMinute) {
                    response.setStatus(429);
                    response.setContentType("application/json");
                    response.getWriter().write("{\"error\":\"Too many AI requests. Please wait a minute and try again.\"}");
                    return;
                }
                timestamps.addLast(now);
            }
        }
        filterChain.doFilter(request, response);
    }
}
