import {
  ArrowDownUp,
  ChevronDown,
  Circle,
  CircleDot,
  ExternalLink as ExternalIcon,
  Eye,
  EyeOff,
  Square,
  SquareCheck,
  SquareMinus,
  Star,
  X,
} from "lucide";
import type { IconNode } from "lucide";

export const ICONS = {
  check: SquareCheck,
  chevron: ChevronDown,
  circle: Circle,
  dot: CircleDot,
  external: ExternalIcon,
  eye: Eye,
  hide: EyeOff,
  mixed: SquareMinus,
  sort: ArrowDownUp,
  star: Star,
  unchecked: Square,
  x: X,
} satisfies Record<string, IconNode>;

const mask = (node: IconNode, fill = "none") => {
  const body = node
    .map(([tag, props]) => {
      const attributes = Object.entries(props)
        .map(([key, value]) => `${key}='${value}'`)
        .join(" ");
      return `<${tag} ${attributes}/>`;
    })
    .join("");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='${fill}' stroke='black' stroke-linecap='round' stroke-linejoin='round' stroke-width='2'>${body}</svg>`;
  const encoded = svg.replaceAll("<", "%3C").replaceAll(">", "%3E");
  return `--mask: url("data:image/svg+xml,${encoded}")`;
};

export const iconStyles = [
  ...Object.entries(ICONS).map(
    ([name, node]) => `.icon-${name}{${mask(node)}}`
  ),
  `.save[aria-pressed=true] .icon-star{${mask(Star, "black")}}`,
].join("\n");
