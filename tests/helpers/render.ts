import { isValidElement, type ReactNode } from "react";

/**
 * Runs a page's server components and collects every prop and text in it as one
 * string. That is a little more than Next.js sends to the browser, so a secret
 * that is missing here is missing there too.
 */
export async function everythingIn(node: ReactNode): Promise<string> {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (Array.isArray(node)) {
    return (await Promise.all(node.map(everythingIn))).join("\n");
  }
  if (!isValidElement<Record<string, unknown>>(node)) return String(node);

  const { children, ...props } = node.props;
  const parts = [
    JSON.stringify(props, (_, value) =>
      isValidElement(value) ? undefined : value,
    ),
  ];
  if (typeof node.type === "function") {
    try {
      const Component = node.type as (props: unknown) => ReactNode;
      parts.push(await everythingIn(await Component(node.props)));
    } catch (error) {
      // Client components need React hooks. Their props are what gets sent.
      if (!isHookError(error)) throw error;
    }
  }
  parts.push(await everythingIn(children as ReactNode));
  return parts.join("\n");
}

const isHookError = (error: unknown) =>
  error instanceof TypeError &&
  /use(State|Transition|Ref|Id)/.test(error.message);
