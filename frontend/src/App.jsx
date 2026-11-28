import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

const Landing = lazy(() => import("./pages/Landing.jsx"));
const SignIn = lazy(() => import("./pages/SignIn.jsx"));
const Docs = lazy(() => import("./pages/Docs.jsx"));
const Checkout = lazy(() => import("./pages/Checkout.jsx"));
const LinkPage = lazy(() => import("./pages/LinkPage.jsx"));
const Dashboard = lazy(() => import("./dashboard/Dashboard.jsx"));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="min-h-screen bg-white" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/signin" element={<SignIn />} />
          <Route path="/docs" element={<Docs />} />
          <Route path="/pay/:token" element={<Checkout />} />
          <Route path="/l/:slug" element={<LinkPage />} />
          <Route path="/dashboard/*" element={<Dashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
