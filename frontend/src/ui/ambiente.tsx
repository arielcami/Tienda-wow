import { useEffect, useRef, type ReactNode } from 'react';

/** Marco ornamentado con filigrana dorada en las cuatro esquinas. */
export function Marco({ children, className = '', as: Tag = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'main' }) {
  return (
    <Tag className={'marco ' + className}>
      <span className="esq esq-1" aria-hidden="true" />
      <span className="esq esq-2" aria-hidden="true" />
      <span className="esq esq-3" aria-hidden="true" />
      <span className="esq esq-4" aria-hidden="true" />
      {children}
    </Tag>
  );
}

/** Brasas que suben lentamente, dibujadas en canvas. Se detienen si la pestaña no está visible o si el usuario prefiere menos movimiento. */
function Brasas({ cantidad }: { cantidad: number }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(devicePixelRatio || 1, 2);
    let w = 0, h = 0, raf = 0;
    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    addEventListener('resize', resize);

    type P = { x: number; y: number; r: number; v: number; d: number; f: number; hue: number; a: number };
    const nueva = (inicio = false): P => ({
      x: Math.random() * w,
      y: inicio ? Math.random() * h : h + 10,
      r: 0.6 + Math.random() * 1.8,
      v: 0.15 + Math.random() * 0.45,
      d: Math.random() * Math.PI * 2,
      f: 0.004 + Math.random() * 0.01,
      hue: Math.random() < 0.2 ? 275 : 32 + Math.random() * 18, // la mayoría oro y fuego; algunas arcanas
      a: 0.35 + Math.random() * 0.5,
    });
    const ps = Array.from({ length: cantidad }, () => nueva(true));

    const paso = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      for (const p of ps) {
        p.y -= p.v;
        p.d += p.f;
        p.x += Math.sin(p.d) * 0.35;
        const vida = Math.min(1, p.y / (h * 0.9));
        const alpha = p.a * vida * (0.75 + Math.sin(p.d * 3) * 0.25);
        if (p.y < -10 || alpha <= 0.01) Object.assign(p, nueva());
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 6);
        g.addColorStop(0, `hsla(${p.hue}, 100%, 70%, ${alpha})`);
        g.addColorStop(1, `hsla(${p.hue}, 100%, 50%, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 6, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(paso);
    };
    const visible = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) raf = requestAnimationFrame(paso);
    };
    visible();
    document.addEventListener('visibilitychange', visible);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [cantidad]);

  return <canvas ref={ref} className="brasas" />;
}

/** Fondo vivo del sitio: humo arcano, brasas, grano de papel y viñeta. */
export function Ambiente({ brasas = 36 }: { brasas?: number }) {
  return (
    <div className="ambiente" aria-hidden="true">
      <div className="humo humo-1" />
      <div className="humo humo-2" />
      <div className="humo humo-3" />
      <Brasas cantidad={brasas} />
      <div className="grano" />
      <div className="vineta" />
    </div>
  );
}
