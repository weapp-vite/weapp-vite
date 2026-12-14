interface RowDataset { readonly baseStyle?: string }

export const paint = (node: { getDataset(): RowDataset; setStyle(s: string): void }, written: string): void => {
  const own = node.getDataset().baseStyle ?? '';
  node.setStyle(written === '' ? own : `${own};${written}`);
};

export function optionalStyle(node: { baseStyle?: string } | undefined): string {
  return node?.baseStyle ?? '';
}
