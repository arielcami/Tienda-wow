/** Copia sin tocar la selección visible de la página. */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Sin HTTPS (por ejemplo, entrando por la IP) el navegador no ofrece el portapapeles moderno:
    // se copia desde un campo fuera de la pantalla y se devuelve el foco a donde estaba.
    const foco = document.activeElement as HTMLElement | null;
    const aux = document.createElement('textarea');
    aux.value = texto;
    aux.readOnly = true;
    aux.style.cssText = 'position:fixed;top:0;left:-9999px';
    document.body.append(aux);
    aux.select();
    const ok = document.execCommand('copy');
    aux.remove();
    foco?.focus({ preventScroll: true });
    return ok;
  }
}
