import { Component, type ComponentType, type ReactNode } from "react";
import { report } from "../../lib/trouble";

type BoundaryProps = {
  children: ReactNode;
  /** Shown in its place should it break; nothing, if left out. */
  instead?: ReactNode;
  onBreak?: () => void;
};

/** Without one of these around it, a part that throws takes the whole page with it. */
export class Boundary extends Component<BoundaryProps, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(error: unknown) {
    report("a part of the page", error instanceof Error ? error.message : String(error));
    this.props.onBreak?.();
  }
  render() { return this.state.broken ? this.props.instead ?? null : this.props.children; }
}

/** A part used all over the page, each in a boundary of its own. `Instead` gets the same properties. */
export function apart<P extends object>(Part: ComponentType<P>, Instead?: ComponentType<P>) {
  return (props: P) => <Boundary instead={Instead && <Instead {...props} />}><Part {...props} /></Boundary>;
}
