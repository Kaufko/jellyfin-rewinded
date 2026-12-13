import type { Handle } from "@sveltejs/kit";

// Security headers middleware
// Applied to all responses to protect against common web vulnerabilities
export const handle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);

  // Content Security Policy - restrict resource loading
  // Allow same-origin resources, inline styles (required for SvelteKit), and self
  const cspDirectives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data: https:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ];

  response.headers.set(
    "Content-Security-Policy",
    cspDirectives.join("; "),
  );

  // Prevent clickjacking
  response.headers.set("X-Frame-Options", "DENY");

  // Prevent MIME type sniffing
  response.headers.set("X-Content-Type-Options", "nosniff");

  // Referrer policy - don't send referrer to third parties
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // Permissions Policy - restrict browser features
  response.headers.set(
    "Permissions-Policy",
    [
      "camera=()",
      "microphone=()",
      "geolocation=()",
      "payment=()",
      "usb=()",
      "fullscreen=(self)",
    ].join(", "),
  );

  // X-XSS-Protection (legacy, for older browsers)
  response.headers.set("X-XSS-Protection", "1; mode=block");

  return response;
};
