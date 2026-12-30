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
    /** Where the logo stands over a pond this wide and tall: left, top, width, height
     *  of its 900 by 702 sheet. Its shadow lies in the water. */
    cast?: ((wide: number, tall: number) => [number, number, number, number] | null) | null;
  },
): () => void;
