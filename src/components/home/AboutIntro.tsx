import { site } from "../../content/site";
import { GlassIconLink } from "../ui/GlassIconLink";
import { GlassSurface } from "../ui/GlassSurface";
import { InlineText } from "../ui/InlineText";
import { Picture } from "../ui/Picture";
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
        <Picture files={["/media/profile-lego-exhibition.jpg"]} alt="Renjun Gao at a LEGO exhibition" width={481} height={571} />
      </GlassSurface>
      </SectionBody>
    </>
  );
}
