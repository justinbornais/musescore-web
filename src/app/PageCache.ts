const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PAGES = 3;

/** Small LRU for rendered SVG in the currently committed layout. */
export class PageCache {
  private readonly pages = new Map<number, string>();
  private bytes = 0;

  get(page: number): string | undefined {
    const svg = this.pages.get(page);
    if (svg !== undefined) {
      this.pages.delete(page);
      this.pages.set(page, svg);
    }
    return svg;
  }

  set(page: number, svg: string): void {
    const previous = this.pages.get(page);
    if (previous !== undefined) {
      this.bytes -= previous.length * 2;
      this.pages.delete(page);
    }
    // Charge two bytes per UTF-16 code unit even if the browser stores ASCII compactly.
    const size = svg.length * 2;
    if (size > MAX_BYTES) return;
    this.pages.set(page, svg);
    this.bytes += size;
    for (const [oldest, rendered] of this.pages) {
      if (this.pages.size <= MAX_PAGES && this.bytes <= MAX_BYTES) break;
      this.pages.delete(oldest);
      this.bytes -= rendered.length * 2;
    }
  }

  clear(): void {
    this.pages.clear();
    this.bytes = 0;
  }
}
