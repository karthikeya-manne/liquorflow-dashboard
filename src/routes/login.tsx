import { createFileRoute } from "@tanstack/react-router";

import { useRef, useState } from "react";

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
} from "firebase/auth";

import { getFirebaseAuth } from "../lib/firebase";
import { firebaseAuthErrorMessage } from "@/lib/firebase-auth-errors";
import { getMe, homePath, registerDepotAccount } from "@/lib/api/portal";
import { createShop as createShopApi } from "@/lib/api/liquorflow";
import { syncProducts } from "../lib/syncProducts";

import { useAuth } from "@/lib/auth-context";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import PageLoader from "../components/PageLoader";

export const Route = createFileRoute("/login")({
  ssr: false,
  component: LoginPage,
});

function LoginPage() {
  const { user, isLoading } = useAuth();
  const navigate = useNavigate();

  const [isSignup, setIsSignup] = useState(false);
  const [accountKind, setAccountKind] = useState<"shop" | "depot">("shop");
  const [shopName, setShopName] = useState("");
  const [shopCategory, setShopCategory] = useState("Wines");
  const [depotName, setDepotName] = useState("");
  const [email, setEmail] = useState("");
  const signingUp = useRef(false);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetMessage, setResetMessage] = useState("");

  useEffect(() => {
    if (isLoading || !user || signingUp.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const profile = await getMe();
        if (!cancelled) void navigate({ to: homePath(profile), replace: true });
      } catch (err: unknown) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not open your warehouse account");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, isLoading, navigate]);

  if (isLoading || (user && !error)) {
    return <PageLoader />;
  }

  async function handleAuth() {

    if (
      !email ||
      !password ||
      (isSignup && accountKind === "shop" && !shopName.trim()) ||
      (isSignup && accountKind === "depot" && !depotName.trim())
    ) {

      setError("Please fill all fields");

      return;
    }

    setLoading(true);

    setError("");

    try {

      if (isSignup) {
        signingUp.current = true;
        await createUserWithEmailAndPassword(getFirebaseAuth(), email, password);
        if (accountKind === "depot") {
          await registerDepotAccount(depotName.trim());
          window.location.replace("/depot");
          return;
        }
        const shop = await createShopApi({ shopName: shopName.trim(), shopCategory });
        await syncProducts(shop.id);
        localStorage.setItem("selectedShopId", shop.id);
        signingUp.current = false;
        void navigate({ to: "/dashboard", replace: true });
        return;
      }

      await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
      return;

    } catch (err: unknown) {
      console.error(err);
      signingUp.current = false;
      if (isSignup) await getFirebaseAuth().signOut().catch(() => undefined);
      setError(firebaseAuthErrorMessage(err));
    } finally {

      setLoading(false);

    }
  }

  async function handlePasswordReset() {
    setResetMessage("");
    setError("");

    if (!email.trim()) {
      setError("Enter your email to reset your password");
      return;
    }

    try {
      await sendPasswordResetEmail(getFirebaseAuth(), email.trim());
      setResetMessage("Password reset email sent. Check your inbox.");
    } catch (err: unknown) {
      setError(firebaseAuthErrorMessage(err));
    }
  }

  return (
    <div className="min-h-screen bg-black flex items-center justify-center p-6">

      <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-8">

      <div className="flex justify-center mb-6">

<img
  src="/logo-full.png"
  alt="LiquorFlow"
  className="w-[380px] max-w-full object-contain"
/>

</div>

<p className="text-zinc-400 text-center mb-8">

Inventory & Billing Solution

</p>

        <div className="space-y-4">

          {isSignup && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAccountKind("shop")}
                  className={`rounded-lg border p-3 text-sm font-semibold ${accountKind === "shop" ? "border-orange-500 bg-orange-500 text-black" : "border-zinc-700 text-zinc-300"}`}
                >
                  Shop
                </button>
                <button
                  type="button"
                  onClick={() => setAccountKind("depot")}
                  className={`rounded-lg border p-3 text-sm font-semibold ${accountKind === "depot" ? "border-orange-500 bg-orange-500 text-black" : "border-zinc-700 text-zinc-300"}`}
                >
                  Warehouse
                </button>
              </div>
              {accountKind === "shop" ? (
                <>
                  <p className="text-sm text-zinc-400">Create a shop account for a liquor shop.</p>
                  <input
                    type="text"
                    placeholder="Shop name"
                    value={shopName}
                    onChange={(e) => setShopName(e.target.value)}
                    className="w-full p-3 rounded-lg bg-zinc-800 border border-zinc-700 text-white"
                  />
                  <select
                    value={shopCategory}
                    onChange={(e) => setShopCategory(e.target.value)}
                    className="w-full p-3 rounded-lg bg-zinc-800 border border-zinc-700 text-white"
                  >
                    <option value="Wines">Wines</option>
                    <option value="Walk-in">Walk-in</option>
                  </select>
                </>
              ) : (
                <>
                  <p className="text-sm text-zinc-400">Create a warehouse account. Shops are assigned after you sign in.</p>
                  <input
                    type="text"
                    placeholder="Warehouse name"
                    value={depotName}
                    onChange={(e) => setDepotName(e.target.value)}
                    className="w-full p-3 rounded-lg bg-zinc-800 border border-zinc-700 text-white"
                  />
                </>
              )}
            </>
          )}

          <input
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) =>
              setEmail(e.target.value)
            }
            className="w-full p-3 rounded-lg bg-zinc-800 border border-zinc-700 text-white"
          />

          <input
            type="password"
            placeholder="Password"
            value={password}
            onChange={(e) =>
              setPassword(e.target.value)
            }
            className="w-full p-3 rounded-lg bg-zinc-800 border border-zinc-700 text-white"
          />

          {error && (

            <div className="bg-red-500/20 border border-red-500 text-red-400 p-3 rounded-lg text-sm">

              {error}

            </div>

          )}

          {resetMessage && (
            <div className="bg-green-500/20 border border-green-500 text-green-400 p-3 rounded-lg text-sm">
              {resetMessage}
            </div>
          )}

          <button
            onClick={handleAuth}
            disabled={loading}
            className="w-full bg-orange-500 hover:bg-orange-600 disabled:opacity-50 transition-all p-3 rounded-lg font-semibold text-white"
          >

            {loading
              ? "Please wait..."
              : isSignup
              ? "Create Account"
              : "Login"}

          </button>

        </div>

        <button
          onClick={() =>
            setIsSignup(!isSignup)
          }
          className="mt-6 text-orange-400 hover:text-orange-300 transition-all"
        >

          {isSignup
            ? "Already have an account? Login"
            : "Create Account"}

        </button>

        {!isSignup && (
          <button
            type="button"
            onClick={handlePasswordReset}
            className="mt-4 w-full text-zinc-400 hover:text-orange-300 text-sm transition-all"
          >
            Forgot password?
          </button>
        )}

      </div>

    </div>
  );
}