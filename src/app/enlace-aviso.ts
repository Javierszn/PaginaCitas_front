export function normalizarEnlaceAviso(valor?: string | null): string | null {
  const texto = valor?.trim() ?? '';
  const autoridad = /^https?:\/\/([^/?#]+)/i.exec(texto)?.[1];
  if (!autoridad || autoridad.includes('@') || texto.length > 500 || /[\s\\\u0000-\u001f\u007f]/u.test(texto)) return null;

  try {
    const url = new URL(texto);
    return url.hostname && !url.username && !url.password && url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}
