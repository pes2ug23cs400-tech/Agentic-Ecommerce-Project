import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error("UI crashed", error, info?.componentStack);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="container py-5 text-center text-white">
        <h1 className="h3">Something went wrong</h1>
        <p className="text-secondary">An unexpected error occurred. Reloading usually fixes it.</p>
        <button className="btn btn-warning" onClick={() => window.location.assign("/")}>
          Back to the shop
        </button>
      </div>
    );
  }
}
