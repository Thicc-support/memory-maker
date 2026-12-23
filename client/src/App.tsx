import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Home from "@/pages/Home";
import Create from "@/pages/Create";
import Profile from "@/pages/Profile";
import BookView from "@/pages/BookView";
import Pricing from "@/pages/Pricing";
import Terms from "@/pages/Terms";
import Privacy from "@/pages/Privacy";
import Refund from "@/pages/Refund";
import OrderSuccess from "@/pages/OrderSuccess";
import AdminPrintReview from "@/pages/AdminPrintReview";
import AdminDashboard from "@/pages/AdminDashboard";
import AdminOrders from "@/pages/AdminOrders";
import AdminOrderDetail from "@/pages/AdminOrderDetail";
import AdminFulfillment from "@/pages/AdminFulfillment";
import AdminCustomers from "@/pages/AdminCustomers";
import AdminBooks from "@/pages/AdminBooks";
import AdminBookPreview from "@/pages/AdminBookPreview";
import Examples from "@/pages/Examples";
import ExampleDetail from "@/pages/ExampleDetail";
import Occasion from "@/pages/Occasion";
import ShareBook from "@/pages/ShareBook";

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/create" component={Create} />
      <Route path="/examples" component={Examples} />
      <Route path="/examples/:slug" component={ExampleDetail} />
      <Route path="/occasions/:slug" component={Occasion} />
      <Route path="/share/:token" component={ShareBook} />
      <Route path="/profile" component={Profile} />
      <Route path="/book/:id" component={BookView} />
      <Route path="/pricing" component={Pricing} />
      <Route path="/terms" component={Terms} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/refund" component={Refund} />
      <Route path="/order/success" component={OrderSuccess} />
      <Route path="/admin" component={AdminDashboard} />
      <Route path="/admin/orders/:id" component={AdminOrderDetail} />
      <Route path="/admin/orders" component={AdminOrders} />
      <Route path="/admin/print-review" component={AdminPrintReview} />
      <Route path="/admin/fulfillment" component={AdminFulfillment} />
      <Route path="/admin/customers" component={AdminCustomers} />
      <Route path="/admin/books/:id" component={AdminBookPreview} />
      <Route path="/admin/books" component={AdminBooks} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
