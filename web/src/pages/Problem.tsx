import { Component, type ReactNode } from "react";
import { Header } from "../components/Header";
import { Link } from "../router";

function Problem({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="gutter flex-1 pt-8 pb-16 wide:pt-16">
        <h1 className="display max-w-[14ch] text-[clamp(2.75rem,6.4vw,6.5rem)]">{title}</h1>
        <p className="mt-6 mb-8 text-[1.125rem] leading-relaxed text-muted">{text}</p>
        {children}
      </main>
    </div>
  );
}

export function NotFound() {
  return (
    <Problem title="Page not found" text="This address doesn't exist.">
      <Link href="/" className="action w-fit bg-ink text-white">
        Go to the start page
      </Link>
    </Problem>
  );
}

/** Without this a crash, or a part of the site that fails to load, leaves an empty page. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  // The links in the header lead to another page, which may well work.
  retry = () => this.setState({ failed: false });
  componentDidMount() {
    window.addEventListener("popstate", this.retry);
  }
  componentWillUnmount() {
    window.removeEventListener("popstate", this.retry);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Problem title="Something went wrong" text="Reload the page and try again.">
        <button onClick={() => window.location.reload()} className="action bg-ink text-white">
          Reload the page
        </button>
      </Problem>
    );
  }
}
