import { Mail, type LucideIcon } from "lucide-react";

export type NavItem = {
  id: string;
  label: string;
  href: string;
};

export type SocialItem = {
  label: string;
  href: string;
  icon: LucideIcon | string;
  /** Selects the platform color the glass takes on when hovered (liquid-glass.css). */
  brand: "scholar" | "github" | "linkedin" | "bilibili" | "youtube" | "email";
};

export type InlineLink = { label: string; href: string };
export type InlineContent = (string | InlineLink | { emoji: string } | { strong: string })[];

export type AboutParagraph = {
  title?: string;
  text: InlineContent;
};

export type PublicationAuthor = {
  name: string;
  equalContribution?: boolean;
  corresponding?: boolean;
};


/** Pictures go by their file; sizes, smaller formats, stand-ins and the first frames of the animated ones are in
 * media.json (scripts/media.mjs). Where there are several sizes of a picture, the page picks (ui/Picture.tsx). */
export type PublicationPreview = {
  width: number;
  height: number;
  thumbs: string[];
  full: string;
};

const publicationImages = (name: string, width: number, height: number, thumbSizes = [640, 880]): PublicationPreview => ({
  width, height,
  thumbs: thumbSizes.map((size) => `/media/derived/${name}.thumb-${size}.webp`),
  full: `/media/derived/${name}.full.webp`,
});
const publicationLoop = (name: string, width: number, height: number): PublicationPreview => ({
  width, height,
  thumbs: [`/media/derived/${name}.thumb.webp`],
  full: `/media/derived/${name}.full.webp`,
});

const logoImages = (name: string) => [2, 3].map((times) => `/media/derived/${name}.logo-${times}x.webp`);

export type Publication = {
  id: string;
  title: string;
  authors: PublicationAuthor[];
  venue: string;
  year?: string;
  award?: string;
  /** The original the page's own versions (`preview`) were made from. */
  image: string;
  preview: PublicationPreview;
  selected?: boolean;
  links?: { label: string; href: string }[];
  /** Small project logo shown before the title. */
  logo?: string;
  /** Colours for the words of the project name (the title up to its first colon). */
  nameColors?: string[];
};

/** Co-author homepages: their names link there wherever they appear in a paper's author list. */
export const authorHomepages: Record<string, string> = {
  "Junxiang Yang": "https://cfdyang521.github.io/",
  "Xiangjie Kong": "https://xiangjie-kong.github.io/",
  "Boyi Fu": "https://boyifu-ai.github.io/",
  "Cheng Li": "https://github.com/chengli24",
  "Guyue Zhou": "https://air.tsinghua.edu.cn/en/info/1046/1196.htm",
  "Dasa Gu": "https://dasagu.people.ust.hk/",
  "Alexis Kai Hon Lau": "https://ce.hkust.edu.hk/node/2248"
};

export type ShowcaseItem = {
  id: string;
  title: string;
  summary: string;
  body?: string;
  /** Bullet points set like the CV, after the body if there is one, else after the summary. */
  points?: InlineContent[];
  /** Words over the bus that can be driven below the video (portfolio/BusDrive.tsx). */
  drive?: { title: string; text: string };
  /** Stacked-alpha film: color above, alpha below (TransparentVideo). `light` is the card's for slow lines. */
  film?: { card: string; light: string; detail: string; poster: string };
  /** The originals, and the page's own versions of them. */
  image: string;
  imageFiles?: string[];
  imageFit?: "cover" | "contain";
  detailImage: string;
  detailFile?: string;
  video?: string;
  href?: string;
  /** The project's page in the design portfolio. */
  portfolio?: string;
};

export type Membership = {
  title: string;
  subtitle: string;
  period: string;
  body: string;
  logo?: string;
  logoFiles?: string[];
  links: { label: string; href: string }[];
};

export type CareerEntry = {
  /** One period, or several (newest first) for a position held more than once. */
  period: string | string[];
  institution: string;
  href: string;
  logo: string;
  logoFiles?: string[];
  role: string;
  group: string;
  groupHref?: string;
  mentors?: { name: string; href?: string }[];
  /** Kept here but not shown on the site (set to false, or remove, to show it again). */
  hidden?: boolean;
  /** Short facts on one line, e.g. GPA and rank: the value is emphasised, label and note are not. */
  facts?: { label?: string; value: string; note?: string }[];
  description: string;
};

// A featured certificate or photo in the Honors & Awards gallery; each thumb and full share one framing.
export type HonorHighlight = {
  id: string;
  title: string;
  venue: string;
  /** Several images play as a slow crossfade carousel; the first is the cover. */
  /** `label` is printed over the photo (and added to the viewer caption), e.g. the year of a recurring award. */
  images: { thumb: string; full: string; width: number; height: number; alt?: string; fit?: "cover" | "contain"; label?: { year: string; name: string } }[];
  /** Photos fill the card; certificates are shown whole (an image may override this). */
  fit: "cover" | "contain";
};

const scholarProfile = "https://scholar.google.com/citations?user=qM5-vjQAAAAJ&hl=zh-CN&oi=sra";

export const emoji = {
  medal: "/media/icons/emoji-1st-place-medal.svg",
  trophy: "/media/icons/emoji-trophy.svg"
};

export const site = {
  name: "Renjun Gao",
  shortName: "Renjun Gao",
  hero: {
    title: "Hi, I'm Renjun (Stephen) Gao.",
    prefix: "Work on",
    words: [
      "robot learning.",
      "dexterous manipulation.",
      "robotic mechanisms.",
      "numerical simulation."
    ]
  },
  nav: [
    { id: "home", label: "Home", href: "/#home" },
    { id: "about", label: "About", href: "/#about" },
    { id: "publications", label: "Publications", href: "/#publications" },
    { id: "projects", label: "Projects", href: "/#projects" }
  ] satisfies NavItem[],
  socials: [
    { label: "Google Scholar", href: scholarProfile, icon: "/media/icons/googlescholar.svg", brand: "scholar" },
    { label: "GitHub", href: "https://github.com/Stephen-Anakbhs", icon: "/media/icons/github.svg", brand: "github" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/renjun-gao/", icon: "/media/icons/linkedin.svg", brand: "linkedin" },
    { label: "Bilibili", href: "https://space.bilibili.com/162983506", icon: "/media/icons/bilibili.svg", brand: "bilibili" },
    { label: "YouTube", href: "https://www.youtube.com/@anakbhs2782", icon: "/media/icons/youtube.svg", brand: "youtube" },
    { label: "Email", href: "mailto:renjgao@gmail.com", icon: Mail, brand: "email" }
  ] satisfies SocialItem[],
  about: [
    {
      text: ["I'm Renjun (Stephen) Gao (高仁俊). I'm passionate about robotics, and I'm a professional LEGO Technic MOC (My Own Creation) designer in China. Both come from the same place: I love making things move."]
    },
    {
      text: [
        "I obtained a B.S. in Computer Science from Macau University of Science and Technology (MUST) in 2026 as one of two ",
        { label: "President's Gold Medalists", href: "https://2026-congregation.must.edu.mo/page/award-president.html?locale=en_US" },
        " among about 3,000 graduates. I've been fortunate to be advised by ",
        { label: "Prof. Yue Wang", href: "https://yuewang.xyz/" },
        " at USC on humanoid whole-body control and teleoperation, ",
        { label: "Prof. Guyue Zhou", href: "https://air.tsinghua.edu.cn/en/info/1046/1196.htm" },
        " at Tsinghua AIR on LEGO-based robot design and control, and ",
        { label: "Prof. Junxiang Yang", href: "https://cfdyang521.github.io/" },
        " at MUST on energy-stable phase-field methods for 3D reconstruction."
      ]
    },
    {
      title: "Robots:",
      text: ["I want to build robots that can do useful things in the real world. A robot's behavior depends on its body as much as its algorithms, so I want to design its mechanism, control, and learning together."]
    },
    {
      title: "LEGO:",
      text: [
        "My motorized ",
        { label: "Macau 51A bus", href: "https://portfolio.renjun.one/projects/macau-51a-bus/" },
        " has been exhibited at three China AFOL Festivals, and ",
        { label: "Brick But Agile", href: "https://portfolio.renjun.one/projects/brick-but-agile/" },
        ", the world's first human-scale LEGO dexterous hand, won the Award for Best Technic at the 8th. Today's AI can already generate LEGO models, but it still falls far short of human designers in buildability, part usage, and building techniques. I want to close this gap with a next-generation LEGO generator that designs like an experienced builder and can create models that truly move."
      ]
    }
  ] satisfies AboutParagraph[],
  news: [
    { date: "Aug. 2026", text: ["Brick But Agile won the Award for Best Technic", { emoji: emoji.trophy }, " at the 8th China AFOL Festival."], href: "#projects", label: "Project" },
    { date: "Aug. 2026", text: ["RSC-GestureNet won an Outstanding Student Paper Award", { emoji: emoji.trophy }, " at PRCV 2026."], href: "https://arxiv.org/abs/2608.02200", label: "Paper" },
    { date: "Jun. 2026", text: "I spoke on behalf of the graduates at the Faculty of Innovation Engineering's 2026 graduation ceremony, where I also received the First-Class Honors sash.", href: "https://www.must.edu.mo/id-13630/article/view/id-41205.html?locale=zh_MO", label: "News" },
    { date: "May 2026", text: ["I won the President's Gold Medal", { emoji: emoji.medal }, " at MUST (2 of ~3,000 graduates; top ~0.067%)."], href: "https://2026-congregation.must.edu.mo/page/award-president.html?locale=en_US", label: "Award" },
    { date: "Mar. 2026", text: "LC4-DViT and MVT were accepted to IGARSS 2026. LC4-DViT was named a Best Student Paper Finalist.", href: "https://charlescsyyy.github.io/LC4-DViT/", label: "Project" },
    { date: "2026", text: "Our paper on energy-stable 3D narrow-volume reconstruction was published in Computers & Mathematics with Applications.", href: "https://doi.org/10.1016/j.camwa.2025.11.009", label: "Paper" }
  ],
  experience: [
    {
      period: "Jul. - Aug. 2025",
      institution: "University of Southern California",
      href: "https://www.usc.edu/",
      logo: "/media/logos/psi-lab.svg",
      logoFiles: logoImages("psi-lab"),
      role: "Research Assistant",
      group: "Physical Superintelligence Lab",
      groupHref: "https://psi-lab.ai/",
      mentors: [{ name: "Prof. Yue Wang", href: "https://yuewang.xyz/" }],
      description: "Humanoid teleoperation and whole-body control for Unitree G1, including motion retargeting, trajectory optimization, weighted inverse kinematics, and Apple Vision Pro sim-to-real deployment."
    },
    {
      period: "2025",
      hidden: true,
      institution: "The Hong Kong University of Science and Technology",
      href: "https://hkust.edu.hk/",
      logo: "/media/logos/hkust-emblem.png",
      role: "Research Assistant",
      group: "Remote-sensing research",
      mentors: [{ name: "Prof. Dasa Gu", href: "https://dasagu.people.ust.hk/" }, { name: "Dr. Cheng Li", href: "https://github.com/chengli24" }],
      description: "Land-cover recognition and vision-language models for remote-sensing imagery, including LC4-DViT and MVT."
    },
    {
      period: ["Feb. 2026 - Present", "Jul. - Dec. 2024"],
      institution: "Tsinghua University",
      href: "https://air.tsinghua.edu.cn/en/",
      logo: "/media/logos/tsinghua-air-transparent-hq.webp",
      logoFiles: logoImages("tsinghua-air-transparent-hq"),
      role: "Research Assistant",
      group: "Institute for AI Industry Research, DISCOVER Lab",
      groupHref: "https://www.discover-lab.com/",
      mentors: [{ name: "Prof. Guyue Zhou", href: "https://air.tsinghua.edu.cn/en/info/1046/1196.htm" }],
      description: "Sole creator of Brick But Agile, the first human-scale, tendon-driven LEGO dexterous hand (all 33 GRASP taxonomy grasps, 10/10 Kapandji), from mechanism design to simulation and teleoperation. Earlier: a LEGO-based wheel-legged robot with ESP32 electronics and IMU state estimation."
    },
    {
      period: "From Oct. 2023",
      institution: "Macau University of Science and Technology",
      href: "https://www.must.edu.mo/",
      logo: "/media/logos/must-highres.png",
      logoFiles: logoImages("must-highres"),
      role: "Research Assistant",
      group: "Phase-Field & Computational Fluid Dynamics Team",
      groupHref: "https://cfdyang521.github.io/",
      mentors: [{ name: "Prof. Junxiang Yang", href: "https://cfdyang521.github.io/" }],
      description: "Energy-stable numerical methods for phase-field models, with applications to 3D reconstruction, shape transformation, and image segmentation."
    }
  ] satisfies CareerEntry[],
  education: [
    {
      period: "2022 – 2026",
      institution: "Macau University of Science and Technology",
      href: "https://www.must.edu.mo/",
      logo: "/media/logos/must-highres.png",
      logoFiles: logoImages("must-highres"),
      role: "B.S. in Computer Science",
      group: "Faculty of Innovation Engineering",
      groupHref: "https://fie.must.edu.mo/",
      facts: [
        { label: "GPA", value: "3.95/4.00" },
        { label: "Rank", value: "1/246" },
        { value: "President's Gold Medalist", note: "(top ~0.07%)" }
      ],
      description: ""
    }
  ] satisfies CareerEntry[],
  honors: [
    { id: "president-gold-medal", title: "President's Gold Medal", venue: "MUST, 2026", fit: "cover",
      images: [
        { thumb: "/media/honors/president-gold-medal-1.thumb.webp", full: "/media/honors/president-gold-medal-1.full.webp", width: 2000, height: 1499, alt: "President's Gold Medal, certificate and medal case with Brick But Agile" },
        { thumb: "/media/honors/president-gold-medal-2.thumb.webp", full: "/media/honors/president-gold-medal-2.full.webp", width: 2000, height: 1500, alt: "The engraved President's Gold Medal held by Brick But Agile" },
        { thumb: "/media/honors/president-gold-medal-3.thumb.webp", full: "/media/honors/president-gold-medal-3.full.webp", width: 1707, height: 1280, alt: "President's Medalists announced at the 2026 MUST congregation" }
      ] },
    { id: "first-class-honor-cord", title: "First Class Honor Cord", venue: "MUST, 2026", fit: "cover",
      images: [
        { thumb: "/media/honors/first-class-honor-cord-1.thumb.webp", full: "/media/honors/first-class-honor-cord-1.full.webp", width: 2000, height: 1500, alt: "First Class Honor Cord and certificate" },
        { thumb: "/media/honors/first-class-honor-cord-2.thumb.webp", full: "/media/honors/first-class-honor-cord-2.full.webp", width: 2000, height: 1500, alt: "Receiving the certificate at the Faculty of Innovation Engineering graduation ceremony" },
        { thumb: "/media/honors/first-class-honor-cord-3.thumb.webp", full: "/media/honors/first-class-honor-cord-3.full.webp", width: 2000, height: 1500, alt: "Graduate representative at the 2026 faculty graduation ceremony" },
        { thumb: "/media/honors/first-class-honor-cord-4.thumb.webp", full: "/media/honors/first-class-honor-cord-4.full.webp", width: 2000, height: 1500, alt: "Speaking on behalf of the graduates" }
      ] },
    { id: "institutional-scholarships", title: "Institutional Scholarships", venue: "MUST, 2023, 2024, 2025", fit: "cover",
      images: [
        { thumb: "/media/honors/institutional-scholarships-1.thumb.webp", full: "/media/honors/institutional-scholarships-1.full.webp", width: 1200, height: 900, alt: "At the 2023 MUST scholarship and grant awards ceremony", label: { year: "2023", name: "O Man Cheong Scholarship" } },
        { thumb: "/media/honors/institutional-scholarships-2.thumb.webp", full: "/media/honors/institutional-scholarships-2.full.webp", width: 1248, height: 936, alt: "With the certificate at the 2024 MUST scholarship and grant awards ceremony", label: { year: "2024", name: "Henry Fok Foundation Scholarship" } },
        { thumb: "/media/honors/institutional-scholarships-3.thumb.webp", full: "/media/honors/institutional-scholarships-3.full.webp", width: 1640, height: 1230, alt: "At the 2025 MUST scholarship and grant awards ceremony", label: { year: "2025", name: "Henry Fok Foundation Scholarship" } }
      ] },
    { id: "prcv-outstanding-paper", title: "Outstanding Student Paper Award", venue: "PRCV 2026", fit: "contain",
      images: [{ thumb: "/media/honors/prcv-outstanding-paper.thumb.webp", full: "/media/honors/prcv-outstanding-paper.full.webp", width: 2000, height: 1414 }] },
    { id: "afol-best-technic", title: "Award for Best Technic", venue: "8th China AFOL Festival, 2026", fit: "cover",
      images: [
        { thumb: "/media/honors/afol-best-technic-1.thumb.webp", full: "/media/honors/afol-best-technic-1.full.webp", width: 2000, height: 1500, alt: "Award for Best Technic trophy held by Brick But Agile" },
        { thumb: "/media/honors/afol-best-technic-2.thumb.webp", full: "/media/honors/afol-best-technic-2.full.webp", width: 2000, height: 1500, alt: "With the Brick But Agile poster and trophy at the 8th China AFOL Festival" }
      ] },
    { id: "iet-prize", title: "IET Prize", venue: "IET Hong Kong, 2024", fit: "contain",
      images: [
        { thumb: "/media/honors/iet-prize-1.thumb.webp", full: "/media/honors/iet-prize-1.full.webp", width: 1464, height: 2000, alt: "IET Prize 2024 certificate of excellence" },
        { thumb: "/media/honors/iet-prize-2.thumb.webp", full: "/media/honors/iet-prize-2.full.webp", width: 1440, height: 1080, alt: "Receiving the IET Prize at the IET Hong Kong ceremony", fit: "cover" },
        { thumb: "/media/honors/iet-prize-3.thumb.webp", full: "/media/honors/iet-prize-3.full.webp", width: 1704, height: 1278, alt: "With fellow awardees at the IET Hong Kong dinner", fit: "cover" }
      ] },
    { id: "cumcm-second-prize", title: "National Second Prize", venue: "CUMCM 2024", fit: "contain",
      images: [{ thumb: "/media/honors/cumcm-second-prize.thumb.webp", full: "/media/honors/cumcm-second-prize.full.webp", width: 2000, height: 1300 }] },
    { id: "hku-best-presentation", title: "Best Group Presentation Award", venue: "HKU Summer Institute, 2023", fit: "contain",
      images: [{ thumb: "/media/honors/hku-best-presentation.thumb.webp", full: "/media/honors/hku-best-presentation.full.webp", width: 2000, height: 1419 }] }
  ] satisfies HonorHighlight[],
  awards: [
    { date: "Sep. 2026", lead: "Named to the", title: "Dean's Honor List", detail: "with a scholarship; ranked first in my cohort." },
    { date: "Aug. 2026", lead: "RSC-GestureNet won an", title: "Outstanding Student Paper Award", detail: "at PRCV 2026.", emoji: emoji.trophy },
    { date: "Aug. 2026", lead: "Brick But Agile won the", title: "Award for Best Technic", detail: "at the 8th China AFOL Festival.", emoji: emoji.trophy },
    { date: "Jun. 2026", lead: "Received the", title: "First Class Honor Cord", detail: "and spoke as the graduate representative at MUST." },
    { date: "May 2026", lead: "Won the", title: "President's Gold Medal", detail: "at MUST (2 of ~3,000 graduates; top ~0.067%).", href: "https://2026-congregation.must.edu.mo/page/award-president.html?locale=en_US", emoji: emoji.medal },
    { date: "Mar. 2026", lead: "LC4-DViT was named a", title: "Best Student Paper Finalist", detail: "at IGARSS 2026." },
    { date: "Nov. 2025", lead: "Awarded the", title: "Henry Fok Foundation Scholarship", detail: "at MUST." },
    { date: "Sep. 2025", lead: "Named to the", title: "Dean's Honor List", detail: "with a scholarship." },
    { date: "Dec. 2024", lead: "Received the", title: "IET Prize", detail: "from IET Hong Kong.", href: "https://fie.must.edu.mo/news/article/view/id-32132.html?locale=en_US" },
    { date: "Nov. 2024", lead: "Awarded the", title: "Henry Fok Foundation Scholarship", detail: "at MUST." },
    { date: "Nov. 2024", lead: "Won", title: "Second Prize", detail: "in the national CUMCM.", href: "https://fie.must.edu.mo/news/article/view/id-32681.html?locale=en_US" },
    { date: "Sep. 2024", lead: "Named to the", title: "Dean's Honor List", detail: "with a scholarship; ranked first in my cohort." },
    { date: "Apr. 2024", lead: "Won", title: "First Prize", detail: "in the IEEE-MUST Spring Cup Programming Invitational." },
    { date: "Apr. 2024", lead: "Won the", title: "Excellence Award", detail: "in the MUST Business Innovation Competition." },
    { date: "Nov. 2023", lead: "Awarded the", title: "O Man Cheong Scholarship", detail: "at MUST." },
    { date: "Sep. 2023", lead: "Named to the", title: "Dean's Honor List", detail: "with a scholarship; ranked first in my cohort." },
    { date: "Jul. 2023", lead: "Won the", title: "Best Group Presentation Award", detail: "at HKU Summer Institute." }
  ],
  publications: [
    {
      id: "BBA",
      title: "Brick But Agile: A Compact, Modular Anthropomorphic LEGO\u00ae Dexterous Hand for Education and Research",
      authors: [
        { name: "Renjun Gao", corresponding: true },
        { name: "Cheng Li", corresponding: true },
        { name: "Yuhang Hu" },
        { name: "Xiaolei Ren" },
        { name: "Guyue Zhou", corresponding: true }
      ],
      venue: "In submission",
      logo: "/media/logos/bba-hand.webp",
      nameColors: ["#b8312b", "#c4930f", "#2553a6"],
      // Transparent loop: Blender build -> matched cut to the real hand -> eight grasps -> 33-grasp taxonomy -> visual teleoperation.
      image: "/media/derived/pub-brick-but-agile-anim.full.webp",
      preview: publicationLoop("pub-brick-but-agile-anim", 1440, 810),
      selected: true,
      links: [
        { label: "Website", href: "https://bba.renjun.one/" },
        { label: "Paper", href: "https://arxiv.org/abs/2611.39594" },
        { label: "Video", href: "https://www.youtube.com/watch?v=5xISI4edtag" }
      ]
    },
    {
      id: "GF",
      title: "GestureFuse: Exploiting Graph-Transformer Complementarity for Traffic-Control Gesture Recognition",
      authors: [
        { name: "Cheng Li", equalContribution: true, corresponding: true },
        { name: "Renjun Gao", equalContribution: true, corresponding: true },
        { name: "Chenhao Guan", equalContribution: true },
        { name: "Boyi Fu" },
        { name: "Xiaolei Ren" }
      ],
      venue: "In submission",
      image: "/media/pub-gesturefuse-transparent.webp",
      preview: publicationImages("pub-gesturefuse-transparent", 3163, 1487),
      selected: true,
      links: [
        { label: "Website", href: "https://gesturefuse.renjun.one/" },
        { label: "Paper", href: "https://arxiv.org/abs/2611.41058" }
      ]
    },
    {
      id: "MC",
      title: "MarsCanon: Exact Identity-Footprint Consistency for Martian Surface Segmentation",
      authors: [
        { name: "Cheng Li", equalContribution: true, corresponding: true },
        { name: "Renjun Gao", equalContribution: true, corresponding: true },
        { name: "Ziru Chen" },
        { name: "Weicong Pang" },
        { name: "Xiaolei Ren" }
      ],
      venue: "In submission",
      image: "/media/pub-marscanon-transparent.webp",
      preview: publicationImages("pub-marscanon-transparent", 3519, 2153)
    },
    {
      id: "RSC",
      title: "RSC-GestureNet: Reliability-Aware Selective Causal Recognition of Chinese Traffic Police Gestures",
      authors: [
        { name: "Cheng Li", equalContribution: true, corresponding: true },
        { name: "Renjun Gao", equalContribution: true, corresponding: true },
        { name: "Boyi Fu" }
      ],
      venue: "Chinese Conference on Pattern Recognition and Computer Vision (PRCV), oral presentation",
      year: "2026",
      award: "Outstanding Student Paper",
      image: "/media/pub-rsc-gesturenet-transparent.webp",
      preview: publicationImages("pub-rsc-gesturenet-transparent", 5643, 2397),
      selected: true,
      links: [
        { label: "Paper", href: "https://arxiv.org/pdf/2608.02200" },
        { label: "Code", href: "https://github.com/chengli24/rsc-gesturenet-prcv2026" }
      ]
    },
    {
      id: "TOG",
      title: "3D volume reconstruction based on a phase-field model with high-order polynomials free energy",
      authors: [{ name: "Sheng Su" }, { name: "Renjun Gao" }, { name: "Dongting Cai" }, { name: "Xiangjie Kong" }, { name: "Junxiang Yang", corresponding: true }],
      venue: "ACM Transactions on Graphics (TOG), under review",
      image: "/media/derived/pub-high-order-tog-reconstruction.full.webp",
      preview: publicationLoop("pub-high-order-tog-reconstruction", 1440, 720),
      selected: true
    },
    {
      id: "P1",
      title:
        "Three-dimensional narrow volume reconstruction method with unconditional stability based on a phase-field Lagrange multiplier approach",
      authors: [{ name: "Renjun Gao" }, { name: "Xiangjie Kong" }, { name: "Dongting Cai" }, { name: "Boyi Fu" }, { name: "Junxiang Yang", corresponding: true }],
      venue: "Computers & Mathematics with Applications (CAMWA), vol. 202, pp. 88-112",
      year: "2026",
      image: "/media/pub-lagrange-rotation.webp",
      preview: publicationLoop("pub-lagrange-rotation", 1440, 550),
      selected: true,
      links: [
        { label: "Code", href: "https://github.com/cfdyang521/C-3PO/tree/main" },
        { label: "Paper", href: "https://doi.org/10.1016/j.camwa.2025.11.009" }
      ]
    },
    {
      id: "P2",
      title: "Two lower boundedness-preservity auxiliary variable methods for a phase-field model of 3D narrow volume reconstruction",
      authors: [{ name: "Xiangjie Kong" }, { name: "Renjun Gao" }, { name: "Boyi Fu" }, { name: "Dongting Cai" }, { name: "Junxiang Yang", corresponding: true }],
      venue: "Communications in Nonlinear Science and Numerical Simulation (CNSNS), vol. 143, 108649",
      year: "2025",
      image: "/media/pub-two-lower-bounds.png",
      preview: publicationImages("pub-two-lower-bounds", 2153, 1604),
      links: [{ label: "Paper", href: "https://doi.org/10.1016/j.cnsns.2025.108649" }]
    },
    {
      id: "P3",
      title: "Second-order accurate, maximum principle-preserving, and convergent schemes for the phase-field shape transformation model",
      authors: [{ name: "Sheng Su" }, { name: "Renjun Gao" }, { name: "Junxiang Yang", corresponding: true }],
      venue: "Engineering with Computers",
      year: "2025",
      image: "/media/derived/pub-shape-transformation-sequence.full.webp",
      preview: publicationLoop("pub-shape-transformation-sequence", 1440, 720),
      selected: true,
      links: [{ label: "Paper", href: "https://doi.org/10.1007/s00366-025-02215-y" }]
    },
    {
      id: "P4",
      title: "Phase-field computation for 3D shell reconstruction with an energy-stable and uniquely solvable BDF2 method",
      authors: [{ name: "Dongting Cai" }, { name: "Boyi Fu" }, { name: "Renjun Gao" }, { name: "Xiangjie Kong" }, { name: "Junxiang Yang", corresponding: true }],
      venue: "Computers & Mathematics with Applications (CAMWA), vol. 189, pp. 1-23",
      year: "2025",
      image: "/media/pub-shell-bdf2.png",
      preview: publicationImages("pub-shell-bdf2", 1404, 831, [880]),
      links: [{ label: "Paper", href: "https://doi.org/10.1016/j.camwa.2025.03.022" }]
    },
    {
      id: "P5",
      title: "On the numerical approximation of a phase-field volume reconstruction model: Linear and energy-stable leap-frog finite difference scheme",
      authors: [{ name: "Boyi Fu" }, { name: "Dongting Cai" }, { name: "Xiangjie Kong" }, { name: "Renjun Gao" }, { name: "Junxiang Yang", corresponding: true }],
      venue: "Communications in Nonlinear Science and Numerical Simulation (CNSNS), vol. 151, 109104",
      year: "2025",
      image: "/media/pub-leapfrog-reconstruction.png",
      preview: publicationImages("pub-leapfrog-reconstruction", 1401, 717),
      links: [{ label: "Paper", href: "https://doi.org/10.1016/j.cnsns.2025.109104" }]
    },
    {
      id: "P6",
      title: "LC4-DViT: Land-cover Creation for Land-cover Classification with Deformable Vision Transformer",
      authors: [
        { name: "Kai Wang", equalContribution: true },
        { name: "Siyi Chen", equalContribution: true },
        { name: "Weicong Pang", equalContribution: true },
        { name: "Chenchen Zhang" }, { name: "Renjun Gao" }, { name: "Ziru Chen" },
        { name: "Cheng Li", corresponding: true }, { name: "Dasa Gu", corresponding: true },
        { name: "Rui Huang", corresponding: true }, { name: "Alexis Kai Hon Lau" }
      ],
      venue: "IEEE International Geoscience and Remote Sensing Symposium (IGARSS)",
      year: "2026",
      award: "Best Student Paper Finalist",
      image: "/media/lc4dvit.png",
      selected: true,
      preview: publicationImages("lc4dvit", 2590, 1224),
      links: [
        { label: "Website", href: "https://charlescsyyy.github.io/LC4-DViT/" },
        { label: "Paper", href: "https://arxiv.org/pdf/2511.22812" },
        { label: "Code", href: "https://github.com/weicongpang/LC4-DViT" }
      ]
    },
    {
      id: "P7",
      title: "MVT: Mask-Grounded Vision-Language Models for Taxonomy-Aligned Land-Cover Tagging",
      authors: [
        { name: "Siyi Chen", equalContribution: true },
        { name: "Kai Wang", equalContribution: true },
        { name: "Weicong Pang", equalContribution: true },
        { name: "Ruiming Yang" }, { name: "Ziru Chen" }, { name: "Renjun Gao" },
        { name: "Alexis Kai Hon Lau" }, { name: "Dasa Gu", corresponding: true },
        { name: "Chenchen Zhang", corresponding: true }, { name: "Cheng Li", corresponding: true }
      ],
      venue: "IEEE International Geoscience and Remote Sensing Symposium (IGARSS)",
      year: "2026",
      image: "/media/pub-mvt-transparent.webp",
      preview: publicationImages("pub-mvt-transparent", 4139, 1314),
      links: [
        { label: "Website", href: "https://charlescsyyy.github.io/MVT/" },
        { label: "Paper", href: "https://arxiv.org/pdf/2509.18693" },
        { label: "Code", href: "https://github.com/weicongpang/LandCover-MVT" }
      ]
    }
  ] satisfies Publication[],
  showcase: [
    {
      id: "lego-bus",
      title: "LEGO Technic Bus",
      summary: "A fully motorized 1:20 Macau city bus with rear-wheel drive, steering, a kneeling suspension, and three inward-swinging doors.",
      body: "A 1:20 replica of the 51A bus I rode to school in Macau, eight months in the making.",
      points: [
        [{ strong: "Independently designed the bus and all its mechanical systems from scratch" }, " using ", { strong: "4,000+ standard LEGO bricks" }, ", motorizing every real-bus function with only LEGO motors and Technic elements under Bluetooth remote control."],
        [{ strong: "Fit seven motors inside the true-to-scale body" }, ": two L-motors geared to the ", { strong: "rear axle" }, ", a servo for ", { strong: "rack-and-pinion steering" }, ", one motor for the synchronized front-and-rear ", { strong: "kneeling suspension" }, ", and three for the ", { strong: "inward-swinging doors" }, "."],
        [{ strong: "Modeled the bus in LEGO Studio 2.0" }, " with millimeter-level exterior accuracy and a detailed interior (handrails, passenger seats, driver's seat), and designed custom stickers in Photoshop to enhance authenticity."],
        [{ strong: "Exhibited at the 5th, 6th, and 8th China AFOL Festivals" }, " (Recognized LEGO Events), featured by local media, with ", { strong: "100,000+ views" }, " and 10,000+ likes across social platforms. ", { label: "Interview", href: "https://www.bilibili.com/video/BV15j411B7bt/" }]
      ],
      drive: {
        title: "Drive it yourself",
        text: "This is the full assembly I designed in LEGO Studio. Drive, steer, kneel, and open all three doors, or turn the body see-through and watch the gears, racks, shafts, and links move."
      },
      film: { card: "/media/bus-film-card.mp4", light: "/media/bus-film-card-light.mp4", detail: "/media/bus-film-detail.mp4", poster: "/media/bus-film-poster.webp" },
      image: "/media/hero-bus.jpg",
      imageFiles: ["/media/derived/hero-bus.thumb-640.webp", "/media/derived/hero-bus.thumb-960.webp"],
      detailImage: "/media/lego-bus-collage.png",
      detailFile: "/media/derived/lego-bus-collage.full.webp",
      video: "https://www.youtube.com/embed/_EOPROm5bpk?start=178",
      href: "https://www.youtube.com/watch?v=_EOPROm5bpk&t=178s",
      portfolio: "https://portfolio.renjun.one/projects/macau-51a-bus/"
    },
    {
      id: "wheel-legged-robot",
      title: "LEGO Wheel-Legged Robot",
      summary: "A self-balancing tabletop robot with five-link legs, a custom PCB, Kalman-filter attitude estimation, and PID posture control.",
      body: "Mechanical design and motion control of a tabletop wheel-legged robot, developed at Tsinghua University's DISCOVER Lab.",
      points: [
        [{ strong: "Independently designed a tabletop 5-link LEGO wheel-legged robot" }, ", modeling the full leg-linkage and chassis assembly in Studio 2.0, reinforcing the LEGO structure to carry third-party motors and battery loads without bending or coming apart, and designing 3D-printed adapters in SolidWorks to mount the motors onto the Technic frame."],
        [{ strong: "Designed a custom PCB and programmed the ESP32 C++ control stack" }, " for closed-loop motor control and IMU sensing, pairing ", { strong: "Kalman-filter attitude estimation" }, " with ", { strong: "PID posture control" }, " across the non-rigid LEGO frame."],
        ["Achieved ", { strong: "stable self-balancing during active leg-height changes" }, ", bidirectional locomotion, agile turning, and roll-axis stabilization."]
      ],
      film: { card: "/media/wheel-film-card.mp4", light: "/media/wheel-film-card-light.mp4", detail: "/media/wheel-film-detail.mp4", poster: "/media/wheel-film-poster.webp" },
      image: "/media/wheel-film-poster.webp",
      detailImage: "/media/wheel-film-poster.webp"
    },
    {
      id: "dexterous-hand",
      title: "LEGO Dexterous Hand",
      summary: "The world's first human-scale LEGO dexterous hand: 8 motors, 18 joint axes, and all 33 GRASP taxonomy grasps.",
      body: "Brick But Agile (BBA) won the Award for Best Technic at the 8th China AFOL Festival.",
      points: [
        [{ strong: "Independently designed the world's first human-scale LEGO dexterous hand" }, " (18.4 cm), modular and five-fingered, using standard LEGO parts without custom fabrication, glue, or threaded fasteners. An 8-motor tendon–gear–linkage transmission coordinates ", { strong: "18 joint axes" }, ", with 3.30 N mean maximum fingertip force and 2.35 kg static payload."],
        [{ strong: "Engineered detachable 104 × 16 mm underactuated fingers" }, " within LEGO's fixed part geometry, routing tendons over smooth curved beam surfaces without pulleys for staged, MCP-first closure that adapts to the object on contact."],
        [{ strong: "Designed a three-motor opposable thumb" }, " and a single-motor palm linkage that spreads the fingers and still lets every one of them flex fully. Demonstrated ", { strong: "all 33 GRASP taxonomy grasps" }, " and ", { strong: "10/10 on the Kapandji test" }, "."],
        [{ strong: "Independently developed the control, teleoperation, and simulation stack" }, ": calibrated control and demonstration capture, single-camera HaMeR/MANO teleoperation, and MuJoCo simulation of the tendon transmission. Achieved ", { strong: "10/10 successful trials in each of four teleoperated tasks" }, ", including pinching a 1 × 2 LEGO brick."],
        [{ strong: "Prototyped a sensorless, load-triggered two-speed automatic gearbox" }, " for three-finger flexion: a differential compares input and output speeds to shift from fast closing to a self-locking worm stage on contact, and resets on reversal."]
      ],
      portfolio: "https://portfolio.renjun.one/projects/brick-but-agile/",
      film: { card: "/media/hand-film-card.mp4", light: "/media/hand-film-card-light.mp4", detail: "/media/hand-film-detail.mp4", poster: "/media/hand-film-poster.webp" },
      image: "/media/project-hand.png",
      imageFiles: ["/media/derived/project-hand.thumb-640.webp", "/media/derived/project-hand.thumb-960.webp"],
      imageFit: "contain",
      detailImage: "/media/pub-brick-but-agile.png",
      detailFile: "/media/derived/pub-brick-but-agile.full.webp"
    }
  ] satisfies ShowcaseItem[],
  memberships: [
    {
      title: "Heroes Club LUG / 乐构英雄会",
      logo: "/media/logos/heroes-club-cutout.png",
      logoFiles: logoImages("heroes-club-cutout"),
      subtitle: "Recognized LEGO User Group, Shanghai",
      period: "Dec. 2022 - Present",
      links: [
        { label: "Website", href: "https://www.heroeslug.com/author/anakbhs/" },
        { label: "LEGO recognition", href: "https://lan.lego.com/clubs/21-heroes-club-lug-乐构英雄会lug/" }
      ],
      body:
        "Active member; built LEGO Technic structures including gearboxes, Ackermann steering systems, and automotive chassis."
    },
    {
      title: "FULLBRICK LUG / 福乐方块",
      logo: "/media/logos/fullbrick-transparent.png",
      logoFiles: logoImages("fullbrick-transparent"),
      subtitle: "Recognized LEGO User Group, Fujian",
      period: "Dec. 2021 - Present",
      links: [{ label: "LEGO community directory", href: "https://fancolab.lego.com/communities" }],
      body:
        "Active member and AFOL creator; participated in FULLBRICK events, festival exhibitions, and public STEM-facing LEGO communication."
    }
  ] satisfies Membership[],
  /** Exhibition photos and stories under Membership, four per row; the section stays hidden while this is empty.
   *  Same fields as a project: `image` is the card, `detailImage` and `body` fill the detail sheet. */
  portfolio: [] as ShowcaseItem[],
};
