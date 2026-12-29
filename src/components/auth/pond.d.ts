export function pond(
  canvas: HTMLCanvasElement,
  look?: {
    /** The width of one letter's cell. */
    cell?: number;
    count?: number;
    /** From nose to tail. */
    length?: number;
    dark?: () => boolean;
    /** How far down they swim, as a part of the height. */
    floor?: number;
    /** How far round the middle they leave free, for a mark that stands there. */
    clear?: number;
    /** How far round the middle a fish goes faint, so a mark there can be read. */
    mark?: number;
  },
): () => void;
