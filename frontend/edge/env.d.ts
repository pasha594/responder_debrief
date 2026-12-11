/**
 * The few Workers runtime types the site Worker uses (kept local instead of
 * depending on @cloudflare/workers-types).
 */
interface HTMLRewriterElement {
  setInnerContent(content: string, options?: { html?: boolean }): HTMLRewriterElement;
  append(content: string, options?: { html?: boolean }): HTMLRewriterElement;
  remove(): HTMLRewriterElement;
}

interface HTMLRewriterElementHandler {
  element?(element: HTMLRewriterElement): unknown;
}

declare class HTMLRewriter {
  constructor();
  on(selector: string, handlers: HTMLRewriterElementHandler): HTMLRewriter;
  transform(response: Response): Response;
}
