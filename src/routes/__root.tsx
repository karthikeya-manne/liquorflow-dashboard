import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/lib/auth-context";
import { CartProvider }
from "@/context/CartContext";

import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";

import { Toaster } from "react-hot-toast";


import PageLoader
from "../components/PageLoader";

import { useEffect } from "react";
import { useAuth } from "@/lib/auth-context";
import { SessionRoleProvider, useSessionRole } from "@/lib/session-role";
import { useNavigate, useRouterState } from "@tanstack/react-router";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
 
}>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
    
      { title: "LiquorFlow" },
    
      {
        name: "description",
        content:
          "Liquor Shop Inventory & Billing Management",
      },
    
      {
        name: "author",
        content: "LiquorFlow",
      },
    
      {
        property: "og:title",
        content: "LiquorFlow",
      },
    
      {
        property: "og:description",
        content:
          "Liquor Shop Inventory & Billing Management",
      },
    
      {
        property: "og:type",
        content: "website",
      },
    
      {
        name: "twitter:card",
        content: "summary_large_image",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      {
        rel: "icon",
        type: "image/png",
        href: "/favicon.png",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
  ssr: false,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function AuthGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const { profile, ready } = useSessionRole();
  const navigate = useNavigate();
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });

  const isPublic = pathname === "/login";

  useEffect(() => {
    if (isLoading || !ready) return;
    if (!user && !isPublic) {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (!user || !profile || isPublic) return;

    const shopHome = localStorage.getItem("selectedShopId") ? "/dashboard" : "/select-shop";
    if (profile.role === "depot_admin" && !pathname.startsWith("/depot")) {
      void navigate({ to: "/depot", replace: true });
      return;
    }
    if (profile.role === "shop_owner" && (pathname.startsWith("/government") || pathname.startsWith("/depot"))) {
      void navigate({ to: shopHome, replace: true });
      return;
    }
    if (profile.role === "superadmin" && pathname.startsWith("/depot")) {
      void navigate({ to: "/government", replace: true });
    }
  }, [user, isLoading, ready, profile, isPublic, pathname, navigate]);

  if (isLoading || (user && !ready)) {
    return <PageLoader />;
  }

  if (!user && !isPublic) {
    return <PageLoader />;
  }

  return <>{children}</>;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>

    <AuthProvider>
      <SessionRoleProvider>
      <AuthGate>
  
        <CartProvider>
  
          <Toaster position="top-right" />
  
          <Outlet />
  
        </CartProvider>
  
      </AuthGate>
      </SessionRoleProvider>
    </AuthProvider>
  
  </QueryClientProvider>
  );
}
