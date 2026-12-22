import { useRef } from "react";
import { apart } from "./Boundary";
import { useLiquidHeading } from "./liquidHeading";

type HeadingProps = { title: string; level?: 1 | 2 };

function GlassHeading({ title, level = 2 }: HeadingProps) {
  const Heading = level === 1 ? "h1" : "h2";
  const heading = useRef<HTMLHeadingElement>(null);
  useLiquidHeading(heading);
  return (
    <div className="section-heading">
      <Heading ref={heading}>{title}</Heading>
    </div>
  );
}

export const SectionHeading = apart<HeadingProps>(GlassHeading, ({ title, level = 2 }) => <div className="section-heading">{level === 1 ? <h1>{title}</h1> : <h2>{title}</h2>}</div>);
