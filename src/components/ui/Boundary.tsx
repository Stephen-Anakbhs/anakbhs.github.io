import { Component, type ComponentType, type ReactNode } from "react";
import { report } from "../../lib/trouble";

type BoundaryProps = {
  children: ReactNode;
  /** Shown in its place should it break; nothing, if left out. */
  instead?: ReactNode;
  /** What to do about it. Left out: the part is made anew. */
  onBreak?: () => void;
};

/** Without one of these around it, a part that throws takes the whole page with it. What it stumbled over may be gone
 * the next moment (a translator or an extension at work on the page), so it gets two more chances. */
export class Boundary extends Component<BoundaryProps, { broken: boolean }> {
  state = { broken: false };
  private chances = 2;
  private timer = 0;
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(error: unknown) {
    report("a part of the page", error instanceof Error ? error.message : String(error));
    if (this.props.onBreak) this.props.onBreak();
    else if (this.chances > 0) {
      this.chances -= 1;
      this.timer = window.setTimeout(() => this.setState({ broken: false }), 100);
    }
  }
  componentWillUnmount() { window.clearTimeout(this.timer); }
  render() { return this.state.broken ? this.props.instead ?? null : this.props.children; }
}

/** A part used all over the page, each in a boundary of its own. `Instead` gets the same properties. */
export function apart<P extends object>(Part: ComponentType<P>, Instead?: ComponentType<P>) {
  return (props: P) => <Boundary instead={Instead && <Instead {...props} />}><Part {...props} /></Boundary>;
}
