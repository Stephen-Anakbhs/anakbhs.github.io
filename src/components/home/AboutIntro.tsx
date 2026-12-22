import { site } from "../../content/site";
import { retryOnce } from "../../lib/retryImage";
import { GlassIconLink } from "../ui/GlassIconLink";
import { GlassSurface } from "../ui/GlassSurface";
import { InlineText } from "../ui/InlineText";
import { SectionBody } from "../ui/SectionBody";
import { SectionHeading } from "../ui/SectionHeading";

export function AboutIntro() {
  return (
    <>
      <SectionHeading title="About Me" />
      <SectionBody className="about-body">
      <div className="about-copy">
        <div className="about-text">
          {site.about.map((paragraph, index) => (
            <p key={index}>
              {paragraph.title && <><strong>{paragraph.title}</strong>{" "}</>}
              <InlineText parts={paragraph.text} />
            </p>
          ))}
        </div>
        <div className="social-row">
          {site.socials.map((item) => <GlassIconLink key={item.label} {...item} />)}
        </div>
      </div>
      <GlassSurface material="media" glassType="portrait" className="about-portrait">
        <img src="/media/profile-lego-exhibition.jpg" alt="Renjun Gao at a LEGO exhibition" loading="lazy" decoding="async" width={481} height={571} onError={retryOnce} />
      </GlassSurface>
      </SectionBody>
    </>
  );
}
