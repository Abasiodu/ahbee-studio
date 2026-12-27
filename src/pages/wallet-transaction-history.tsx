import { Navigate } from "react-router-dom";

export default function WalletTransactionHistoryPage() {
  return <Navigate to="/wallet?tab=activity" replace />;
}
