import type { ReactNode } from 'react';

// Desenhos da execução dos exercícios.
// Cada movimento tem duas posições: a de início (clara) e a do esforço (escura),
// com uma seta mostrando para onde o corpo vai. Tudo em SVG, sem depender da internet.

type P = [number, number];

export interface Pose {
  cabeca: P;
  ombro: P;
  quadril: P;
  cotovelo: P;
  mao: P;
  joelho: P;
  pe: P;
}

const CHAO = 185;

function linha(a: P, b: P, w: number, cor: string, key: string) {
  return <line key={key} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={cor} strokeWidth={w} strokeLinecap="round" />;
}

function Corpo({ p, cor, opacidade = 1 }: { p: Pose; cor: string; opacidade?: number }) {
  return (
    <g opacity={opacidade}>
      {linha(p.ombro, p.quadril, 11, cor, 'tronco')}
      {linha(p.quadril, p.joelho, 10, cor, 'coxa')}
      {linha(p.joelho, p.pe, 9, cor, 'perna')}
      {linha(p.ombro, p.cotovelo, 8, cor, 'braco')}
      {linha(p.cotovelo, p.mao, 7, cor, 'antebraco')}
      {linha(p.ombro, p.cabeca, 8, cor, 'pescoco')}
      <circle cx={p.cabeca[0]} cy={p.cabeca[1]} r={11} fill={cor} />
    </g>
  );
}

function Seta({ de, para, curva = 18 }: { de: P; para: P; curva?: number }) {
  const mx = (de[0] + para[0]) / 2;
  const my = (de[1] + para[1]) / 2;
  const dx = para[0] - de[0];
  const dy = para[1] - de[1];
  const comp = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / comp) * curva;
  const cy = my + (dx / comp) * curva;
  return <path d={`M ${de[0]} ${de[1]} Q ${cx} ${cy} ${para[0]} ${para[1]}`} fill="none" stroke="#FF6B1A" strokeWidth={4} strokeLinecap="round" markerEnd="url(#ponta)" />;
}

const EQ = '#9aa1a8';   // equipamento
const CLARO = '#cfd4d9'; // posição inicial

function barra(x: number, y: number, meia = 34) {
  return (
    <g>
      <line x1={x - meia} y1={y} x2={x + meia} y2={y} stroke={EQ} strokeWidth={5} strokeLinecap="round" />
      <rect x={x - meia - 6} y={y - 13} width={9} height={26} rx={3} fill={EQ} />
      <rect x={x + meia - 3} y={y - 13} width={9} height={26} rx={3} fill={EQ} />
    </g>
  );
}

function halter(x: number, y: number) {
  return (
    <g>
      <line x1={x - 11} y1={y} x2={x + 11} y2={y} stroke={EQ} strokeWidth={5} strokeLinecap="round" />
      <rect x={x - 16} y={y - 9} width={8} height={18} rx={2} fill={EQ} />
      <rect x={x + 8} y={y - 9} width={8} height={18} rx={2} fill={EQ} />
    </g>
  );
}

function banco(x: number, y: number, larg = 92, incl = 0) {
  return (
    <g transform={`rotate(${incl} ${x} ${y})`}>
      <rect x={x - larg / 2} y={y} width={larg} height={9} rx={4} fill={EQ} />
      <rect x={x - larg / 2 + 6} y={y + 9} width={7} height={CHAO - y - 9} fill={EQ} />
      <rect x={x + larg / 2 - 13} y={y + 9} width={7} height={CHAO - y - 9} fill={EQ} />
    </g>
  );
}

function chao() {
  return <line x1={10} y1={CHAO} x2={190} y2={CHAO} stroke={EQ} strokeWidth={4} strokeLinecap="round" />;
}

function maquina(x: number, y: number, larg: number, alt: number) {
  return <rect x={x} y={y} width={larg} height={alt} rx={6} fill={EQ} opacity={0.5} />;
}

function cabo(de: P, para: P) {
  return <line x1={de[0]} y1={de[1]} x2={para[0]} y2={para[1]} stroke={EQ} strokeWidth={3} strokeDasharray="6 4" />;
}

function pilha(x: number, y: number) {
  return (
    <g>
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x={x} y={y + i * 11} width={26} height={9} rx={2} fill={EQ} />
      ))}
    </g>
  );
}

export interface Desenho {
  titulo: string;
  poses: [Pose, Pose];
  cenario?: ReactNode;
  equipamento?: (p: Pose) => ReactNode;
  extra?: (p: Pose, inicial: boolean) => ReactNode;
  seta?: (a: Pose, b: Pose) => { de: P; para: P; curva?: number };
}

// --- posturas base ------------------------------------------------------------
const emPe = (over: Partial<Pose> = {}): Pose => ({
  cabeca: [100, 48], ombro: [100, 72], quadril: [100, 118], cotovelo: [100, 100], mao: [100, 128],
  joelho: [100, 152], pe: [100, CHAO], ...over,
});

const sentado = (over: Partial<Pose> = {}): Pose => ({
  cabeca: [92, 64], ombro: [94, 88], quadril: [96, 132], cotovelo: [112, 104], mao: [128, 110],
  joelho: [132, 140], pe: [138, CHAO], ...over,
});

const deitadoBanco = (over: Partial<Pose> = {}): Pose => ({
  cabeca: [44, 116], ombro: [72, 120], quadril: [126, 124], cotovelo: [78, 98], mao: [82, 76],
  joelho: [156, 146], pe: [152, CHAO], ...over,
});

const deitadoChao = (over: Partial<Pose> = {}): Pose => ({
  cabeca: [56, 166], ombro: [80, 168], quadril: [124, 170], cotovelo: [74, 150], mao: [64, 158],
  joelho: [148, 148], pe: [152, CHAO], ...over,
});

export const DESENHOS: Record<string, Desenho> = {
  supino: {
    titulo: 'Supino: desça a barra até o peito e empurre para cima',
    cenario: (
      <>
        {chao()}
        {banco(100, 130, 108)}
      </>
    ),
    poses: [deitadoBanco({ cotovelo: [66, 108], mao: [92, 112] }), deitadoBanco({ cotovelo: [78, 96], mao: [92, 66] })],
    equipamento: (p) => barra(p.mao[0], p.mao[1], 30),
    seta: (a, b) => ({ de: [a.mao[0] + 36, a.mao[1] - 4], para: [b.mao[0] + 36, b.mao[1] + 4], curva: 10 }),
  },
  crossover: {
    titulo: 'Crossover: puxe os cabos à frente do peito',
    cenario: (
      <>
        {chao()}
        {maquina(18, 40, 12, 120)}
        {maquina(170, 40, 12, 120)}
      </>
    ),
    poses: [emPe({ cotovelo: [74, 84], mao: [44, 66] }), emPe({ cotovelo: [92, 96], mao: [112, 104] })],
    equipamento: (p) => (
      <>
        {cabo([24, 44], p.mao)}
        {cabo([176, 44], [200 - p.mao[0], p.mao[1]])}
      </>
    ),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 14 }),
  },
  flexao_braco: {
    titulo: 'Flexão de braço: desça o peito até perto do chão',
    cenario: chao(),
    poses: [
      { cabeca: [36, 110], ombro: [64, 118], quadril: [122, 134], cotovelo: [72, 148], mao: [68, 178], joelho: [152, 150], pe: [180, 178] },
      { cabeca: [34, 142], ombro: [62, 148], quadril: [122, 156], cotovelo: [46, 166], mao: [68, 178], joelho: [152, 166], pe: [180, 178] },
    ],
    seta: (a, b) => ({ de: [a.cabeca[0] - 14, a.cabeca[1]], para: [b.cabeca[0] - 14, b.cabeca[1]], curva: 8 }),
  },
  pullover: {
    titulo: 'Pullover: leve o peso atrás da cabeça e traga de volta',
    cenario: (
      <>
        {chao()}
        {banco(100, 130, 108)}
      </>
    ),
    poses: [deitadoBanco({ cotovelo: [58, 96], mao: [34, 92] }), deitadoBanco({ cotovelo: [76, 94], mao: [92, 70] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 16 }),
  },
  puxada: {
    titulo: 'Puxada: traga a barra até a altura do queixo',
    cenario: (
      <>
        {chao()}
        {maquina(150, 30, 14, 120)}
        {banco(96, 148, 70)}
      </>
    ),
    poses: [sentado({ cotovelo: [104, 62], mao: [112, 34] }), sentado({ cotovelo: [80, 100], mao: [112, 84] })],
    equipamento: (p) => (
      <>
        {cabo([157, 34], p.mao)}
        {barra(p.mao[0], p.mao[1], 26)}
      </>
    ),
    seta: (a, b) => ({ de: [a.mao[0] + 32, a.mao[1]], para: [b.mao[0] + 32, b.mao[1]], curva: 10 }),
  },
  remada: {
    titulo: 'Remada: puxe o peso até o abdômen, cotovelos para trás',
    cenario: (
      <>
        {chao()}
        {banco(96, 150, 70)}
        {pilha(160, 96)}
      </>
    ),
    poses: [sentado({ cotovelo: [122, 104], mao: [150, 108] }), sentado({ cotovelo: [84, 108], mao: [112, 116] })],
    equipamento: (p) => cabo([160, 100], p.mao),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 12 }),
  },
  desenvolvimento: {
    titulo: 'Desenvolvimento: empurre os pesos acima da cabeça',
    cenario: chao(),
    poses: [emPe({ cotovelo: [74, 92], mao: [76, 66] }), emPe({ cotovelo: [88, 58], mao: [92, 28] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: [a.mao[0] - 20, a.mao[1]], para: [b.mao[0] - 20, b.mao[1]], curva: 8 }),
  },
  elevacao_lateral: {
    titulo: 'Elevação lateral: suba os braços até a altura dos ombros',
    cenario: chao(),
    poses: [emPe({ cotovelo: [100, 100], mao: [100, 128] }), emPe({ cotovelo: [72, 78], mao: [48, 74] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 16 }),
  },
  elevacao_frontal: {
    titulo: 'Elevação frontal: suba o peso à frente até os ombros',
    cenario: chao(),
    poses: [emPe({ cotovelo: [102, 100], mao: [104, 128] }), emPe({ cotovelo: [118, 82], mao: [142, 74] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 18 }),
  },
  encolhimento: {
    titulo: 'Encolhimento: suba os ombros em direção às orelhas',
    cenario: chao(),
    poses: [emPe({ ombro: [100, 78], cotovelo: [104, 106], mao: [106, 134] }), emPe({ ombro: [100, 66], cotovelo: [104, 96], mao: [106, 124] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: [a.ombro[0] - 22, a.ombro[1]], para: [b.ombro[0] - 22, b.ombro[1]], curva: 6 }),
  },
  rosca: {
    titulo: 'Rosca: dobre o cotovelo, trazendo o peso ao ombro',
    cenario: chao(),
    poses: [emPe({ cotovelo: [102, 104], mao: [106, 134] }), emPe({ cotovelo: [102, 104], mao: [88, 80] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 20 }),
  },
  rosca_punho: {
    titulo: 'Rosca de punho: movimento só do punho, antebraço apoiado',
    cenario: (
      <>
        {chao()}
        {banco(112, 126, 76)}
      </>
    ),
    poses: [sentado({ cotovelo: [112, 122], mao: [146, 126] }), sentado({ cotovelo: [112, 122], mao: [146, 110] })],
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: [a.mao[0] + 18, a.mao[1]], para: [b.mao[0] + 18, b.mao[1]], curva: 8 }),
  },
  triceps: {
    titulo: 'Tríceps na polia: estenda o cotovelo até embaixo',
    cenario: (
      <>
        {chao()}
        {maquina(150, 26, 14, 120)}
      </>
    ),
    poses: [emPe({ cotovelo: [112, 96], mao: [122, 72] }), emPe({ cotovelo: [112, 96], mao: [126, 122] })],
    equipamento: (p) => cabo([157, 30], p.mao),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 12 }),
  },
  triceps_testa: {
    titulo: 'Tríceps testa: desça até a testa e estenda os braços',
    cenario: (
      <>
        {chao()}
        {banco(100, 130, 108)}
      </>
    ),
    poses: [deitadoBanco({ cotovelo: [80, 92], mao: [82, 64] }), deitadoBanco({ cotovelo: [80, 92], mao: [52, 86] })],
    equipamento: (p) => barra(p.mao[0], p.mao[1], 20),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 14 }),
  },
  agachamento: {
    titulo: 'Agachamento: desça até a coxa paralela, peito aberto e joelho alinhado ao pé',
    cenario: chao(),
    poses: [
      emPe({ cabeca: [100, 46], ombro: [100, 70], quadril: [100, 116], cotovelo: [118, 62], mao: [106, 44], joelho: [100, 150], pe: [100, CHAO] }),
      { cabeca: [88, 80], ombro: [92, 104], quadril: [78, 140], cotovelo: [110, 96], mao: [96, 78], joelho: [120, 142], pe: [106, CHAO] },
    ],
    extra: (p, inicial) =>
      inicial ? null : (
        <>
          <line x1={p.quadril[0]} y1={p.quadril[1]} x2={128} y2={148} stroke="#121417" strokeWidth={9} strokeLinecap="round" opacity={0.55} />
          <line x1={128} y1={148} x2={116} y2={CHAO} stroke="#121417" strokeWidth={8} strokeLinecap="round" opacity={0.55} />
        </>
      ),
    seta: (a, b) => ({ de: [a.quadril[0] - 26, a.quadril[1]], para: [b.quadril[0] - 26, b.quadril[1]], curva: 8 }),
  },
  afundo: {
    titulo: 'Afundo: passo à frente e desça o joelho de trás',
    cenario: chao(),
    poses: [
      emPe({ cabeca: [88, 48], ombro: [88, 72], quadril: [88, 118], cotovelo: [92, 100], mao: [94, 128], joelho: [88, 152], pe: [88, CHAO] }),
      { cabeca: [86, 62], ombro: [86, 86], quadril: [86, 132], cotovelo: [92, 114], mao: [94, 142], joelho: [132, 146], pe: [138, CHAO] },
    ],
    extra: (p, inicial) =>
      inicial ? null : (
        <>
          <line x1={p.quadril[0]} y1={p.quadril[1]} x2={54} y2={162} stroke="#121417" strokeWidth={9} strokeLinecap="round" />
          <line x1={54} y1={162} x2={62} y2={CHAO} stroke="#121417" strokeWidth={8} strokeLinecap="round" />
        </>
      ),
    equipamento: (p) => halter(p.mao[0], p.mao[1]),
    seta: (a, b) => ({ de: [a.quadril[0] - 24, a.quadril[1]], para: [b.quadril[0] - 24, b.quadril[1]], curva: 8 }),
  },
  leg_press: {
    titulo: 'Leg press: empurre a plataforma sem travar os joelhos',
    cenario: (
      <>
        {chao()}
        {banco(66, 140, 80, -12)}
        {maquina(150, 60, 26, 70)}
      </>
    ),
    poses: [
      { cabeca: [34, 126], ombro: [58, 132], quadril: [100, 140], cotovelo: [58, 156], mao: [70, 162], joelho: [118, 104], pe: [140, 118] },
      { cabeca: [34, 126], ombro: [58, 132], quadril: [100, 140], cotovelo: [58, 156], mao: [70, 162], joelho: [134, 118], pe: [160, 100] },
    ],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 10 }),
  },
  extensora: {
    titulo: 'Cadeira extensora: estenda o joelho até a perna reta',
    cenario: (
      <>
        {chao()}
        {banco(90, 132, 70)}
        {maquina(120, 136, 12, 40)}
      </>
    ),
    poses: [sentado({ cotovelo: [80, 108], mao: [72, 128], joelho: [128, 136], pe: [132, 172] }), sentado({ cotovelo: [80, 108], mao: [72, 128], joelho: [128, 136], pe: [168, 126] })],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 14 }),
  },
  flexora: {
    titulo: 'Mesa flexora: dobre o joelho levando o calcanhar ao glúteo',
    cenario: (
      <>
        {chao()}
        {banco(96, 140, 96)}
      </>
    ),
    poses: [
      { cabeca: [42, 120], ombro: [66, 126], quadril: [112, 134], cotovelo: [62, 148], mao: [74, 154], joelho: [152, 136], pe: [184, 138] },
      { cabeca: [42, 120], ombro: [66, 126], quadril: [112, 134], cotovelo: [62, 148], mao: [74, 154], joelho: [152, 136], pe: [162, 100] },
    ],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 14 }),
  },
  stiff: {
    titulo: 'Stiff: desça com as pernas quase retas, quadril para trás',
    cenario: chao(),
    poses: [
      emPe({ cotovelo: [104, 102], mao: [106, 130] }),
      { cabeca: [78, 86], ombro: [94, 100], quadril: [112, 120], cotovelo: [96, 128], mao: [94, 156], joelho: [110, 152], pe: [106, CHAO] },
    ],
    equipamento: (p) => barra(p.mao[0], p.mao[1], 30),
    seta: (a, b) => ({ de: [a.ombro[0] - 26, a.ombro[1]], para: [b.ombro[0] - 26, b.ombro[1] - 4], curva: 10 }),
  },
  elevacao_pelvica: {
    titulo: 'Elevação pélvica: suba o quadril apertando o glúteo',
    cenario: (
      <>
        {chao()}
        {banco(56, 134, 64)}
      </>
    ),
    poses: [
      { cabeca: [36, 124], ombro: [62, 132], quadril: [112, 172], cotovelo: [64, 152], mao: [84, 160], joelho: [150, 150], pe: [158, CHAO] },
      { cabeca: [36, 124], ombro: [62, 132], quadril: [112, 136], cotovelo: [64, 152], mao: [84, 160], joelho: [150, 150], pe: [158, CHAO] },
    ],
    equipamento: (p) => barra(p.quadril[0], p.quadril[1] - 10, 24),
    seta: (a, b) => ({ de: [a.quadril[0] + 26, a.quadril[1]], para: [b.quadril[0] + 26, b.quadril[1]], curva: 8 }),
  },
  abdutora: {
    titulo: 'Cadeira abdutora: abra as pernas contra o apoio',
    cenario: (
      <>
        {chao()}
        {banco(96, 140, 70)}
        {maquina(116, 142, 10, 36)}
        {maquina(68, 142, 10, 36)}
      </>
    ),
    poses: [sentado({ joelho: [122, 142], pe: [120, 174] }), sentado({ joelho: [152, 150], pe: [176, 170] })],
    seta: (a, b) => ({ de: a.joelho, para: b.joelho, curva: 10 }),
  },
  panturrilha: {
    titulo: 'Panturrilha: suba na ponta dos pés e desça devagar',
    cenario: (
      <>
        {chao()}
        {maquina(80, 170, 44, 15)}
      </>
    ),
    poses: [
      emPe({ cabeca: [100, 58], ombro: [100, 82], quadril: [100, 128], cotovelo: [100, 110], mao: [100, 138], joelho: [100, 152], pe: [100, 172] }),
      emPe({ cabeca: [100, 34], ombro: [100, 58], quadril: [100, 104], cotovelo: [100, 86], mao: [100, 114], joelho: [100, 132], pe: [108, 162] }),
    ],
    seta: (a, b) => ({ de: [a.ombro[0] - 26, a.ombro[1]], para: [b.ombro[0] - 26, b.ombro[1]], curva: 6 }),
  },
  abdominal: {
    titulo: 'Abdominal: suba o tronco enrolando a coluna',
    cenario: chao(),
    poses: [
      deitadoChao({ cabeca: [56, 150], ombro: [80, 160], quadril: [124, 170], cotovelo: [72, 140], mao: [60, 142], joelho: [146, 142], pe: [150, 176] }),
      { cabeca: [84, 124], ombro: [98, 146], quadril: [124, 170], cotovelo: [88, 128], mao: [78, 126], joelho: [146, 142], pe: [150, 176] },
    ],
    seta: (a, b) => ({ de: [a.cabeca[0] - 16, a.cabeca[1]], para: [b.cabeca[0] - 16, b.cabeca[1]], curva: 14 }),
  },
  prancha: {
    titulo: 'Prancha: corpo em linha reta, abdômen firme',
    cenario: chao(),
    poses: [
      { cabeca: [50, 136], ombro: [74, 144], quadril: [122, 152], cotovelo: [74, 170], mao: [96, 176], joelho: [152, 158], pe: [176, 176] },
      { cabeca: [50, 136], ombro: [74, 144], quadril: [122, 152], cotovelo: [74, 170], mao: [96, 176], joelho: [152, 158], pe: [176, 176] },
    ],
  },
  lombar: {
    titulo: 'Lombar: suba o tronco até alinhar com as pernas',
    cenario: (
      <>
        {chao()}
        {maquina(118, 128, 16, 58)}
        {banco(126, 120, 40)}
      </>
    ),
    poses: [
      { cabeca: [58, 148], ombro: [78, 138], quadril: [118, 124], cotovelo: [70, 150], mao: [60, 142], joelho: [146, 140], pe: [150, 176] },
      { cabeca: [56, 112], ombro: [78, 118], quadril: [118, 124], cotovelo: [70, 124], mao: [60, 116], joelho: [146, 140], pe: [150, 176] },
    ],
    seta: (a, b) => ({ de: [a.cabeca[0] - 14, a.cabeca[1]], para: [b.cabeca[0] - 14, b.cabeca[1]], curva: 10 }),
  },
  esteira: {
    titulo: 'Esteira: corrida ou caminhada, tronco ereto',
    cenario: (
      <>
        {chao()}
        {maquina(44, 168, 118, 14)}
        {maquina(150, 90, 10, 80)}
        <line x1={120} y1={92} x2={158} y2={92} stroke={EQ} strokeWidth={5} strokeLinecap="round" />
      </>
    ),
    poses: [
      { cabeca: [92, 50], ombro: [94, 74], quadril: [96, 118], cotovelo: [108, 96], mao: [120, 92], joelho: [84, 142], pe: [78, 166] },
      { cabeca: [92, 50], ombro: [94, 74], quadril: [96, 118], cotovelo: [108, 96], mao: [120, 92], joelho: [116, 138], pe: [128, 160] },
    ],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 12 }),
  },
  bicicleta: {
    titulo: 'Bicicleta: pedale com o tronco apoiado',
    cenario: (
      <>
        {chao()}
        <circle cx={132} cy={150} r={22} fill="none" stroke={EQ} strokeWidth={4} />
        {maquina(60, 140, 50, 10)}
        {maquina(96, 96, 8, 48)}
        <line x1={96} y1={98} x2={128} y2={98} stroke={EQ} strokeWidth={5} strokeLinecap="round" />
      </>
    ),
    poses: [
      sentado({ cabeca: [74, 78], ombro: [78, 100], quadril: [80, 140], cotovelo: [100, 104], mao: [124, 100], joelho: [116, 142], pe: [132, 130] }),
      sentado({ cabeca: [74, 78], ombro: [78, 100], quadril: [80, 140], cotovelo: [100, 104], mao: [124, 100], joelho: [120, 152], pe: [132, 170] }),
    ],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 12 }),
  },
  eliptico: {
    titulo: 'Elíptico: passada longa, sem tirar os pés dos pedais',
    cenario: (
      <>
        {chao()}
        {maquina(52, 164, 110, 10)}
        {maquina(140, 70, 10, 100)}
      </>
    ),
    poses: [
      { cabeca: [92, 52], ombro: [94, 76], quadril: [96, 120], cotovelo: [112, 98], mao: [130, 86], joelho: [78, 144], pe: [68, 162] },
      { cabeca: [92, 52], ombro: [94, 76], quadril: [96, 120], cotovelo: [112, 98], mao: [130, 86], joelho: [118, 142], pe: [136, 162] },
    ],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 10 }),
  },
  escada: {
    titulo: 'Escada: passo firme, sem se pendurar no apoio',
    cenario: (
      <>
        {chao()}
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={120 - i * 4} y={120 + i * 16} width={56} height={9} rx={3} fill={EQ} />
        ))}
      </>
    ),
    poses: [
      { cabeca: [84, 56], ombro: [86, 80], quadril: [88, 122], cotovelo: [100, 100], mao: [112, 96], joelho: [100, 146], pe: [104, 172] },
      { cabeca: [84, 56], ombro: [86, 80], quadril: [88, 122], cotovelo: [100, 100], mao: [112, 96], joelho: [116, 126], pe: [134, 136] },
    ],
    seta: (a, b) => ({ de: a.pe, para: b.pe, curva: 12 }),
  },
  remo_ergometro: {
    titulo: 'Remo: empurre com as pernas e puxe o cabo ao abdômen',
    cenario: (
      <>
        {chao()}
        {maquina(40, 160, 130, 10)}
        {maquina(24, 120, 16, 44)}
      </>
    ),
    poses: [
      { cabeca: [112, 92], ombro: [112, 116], quadril: [116, 152], cotovelo: [96, 122], mao: [74, 126], joelho: [92, 126], pe: [64, 144] },
      { cabeca: [136, 90], ombro: [132, 114], quadril: [124, 152], cotovelo: [142, 128], mao: [116, 138], joelho: [92, 150], pe: [64, 144] },
    ],
    equipamento: (p) => cabo([34, 130], p.mao),
    seta: (a, b) => ({ de: a.ombro, para: b.ombro, curva: 10 }),
  },
  corda: {
    titulo: 'Corda naval: ondas alternadas, joelhos semiflexionados',
    cenario: (
      <>
        {chao()}
        <path d="M 130 150 q 14 -14 28 0 q 14 14 28 0" fill="none" stroke={EQ} strokeWidth={4} strokeLinecap="round" />
      </>
    ),
    poses: [
      { cabeca: [92, 56], ombro: [94, 80], quadril: [94, 124], cotovelo: [112, 102], mao: [128, 118], joelho: [100, 150], pe: [96, CHAO] },
      { cabeca: [92, 56], ombro: [94, 80], quadril: [94, 124], cotovelo: [112, 96], mao: [130, 78], joelho: [100, 150], pe: [96, CHAO] },
    ],
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 12 }),
  },
  burpee: {
    titulo: 'Burpee: desça ao chão, volte e salte',
    cenario: chao(),
    poses: [
      { cabeca: [40, 150], ombro: [66, 156], quadril: [118, 164], cotovelo: [64, 172], mao: [62, 180], joelho: [148, 168], pe: [176, 180] },
      { cabeca: [132, 40], ombro: [132, 64], quadril: [132, 110], cotovelo: [126, 84], mao: [122, 54], joelho: [132, 142], pe: [132, 168] },
    ],
    seta: (a, b) => ({ de: [a.cabeca[0] + 6, a.cabeca[1] - 16], para: [b.cabeca[0] - 14, b.cabeca[1] + 2], curva: 24 }),
  },
  kettlebell: {
    titulo: 'Swing: o movimento vem do quadril, não dos braços',
    cenario: chao(),
    poses: [
      { cabeca: [84, 80], ombro: [96, 96], quadril: [112, 122], cotovelo: [100, 124], mao: [96, 150], joelho: [110, 152], pe: [104, CHAO] },
      emPe({ cotovelo: [112, 94], mao: [134, 92] }),
    ],
    equipamento: (p) => (
      <>
        <circle cx={p.mao[0] + 6} cy={p.mao[1] + 12} r={10} fill={EQ} />
        <path d={`M ${p.mao[0]} ${p.mao[1]} q 6 6 6 10`} fill="none" stroke={EQ} strokeWidth={3} />
      </>
    ),
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 18 }),
  },
  alongamento: {
    titulo: 'Alongamento: leve até sentir, sem dor, e respire',
    cenario: chao(),
    poses: [
      { cabeca: [66, 128], ombro: [84, 138], quadril: [116, 158], cotovelo: [100, 144], mao: [134, 150], joelho: [154, 162], pe: [176, 156] },
      { cabeca: [66, 128], ombro: [84, 138], quadril: [116, 158], cotovelo: [104, 140], mao: [148, 146], joelho: [154, 162], pe: [176, 150] },
    ],
    seta: (a, b) => ({ de: a.mao, para: b.mao, curva: 10 }),
  },
};

export const DESENHOS_DISPONIVEIS = Object.keys(DESENHOS);

/** Desenha a execução de um exercício. */
export function Ilustracao({ nome, tamanho = 120, titulo }: { nome?: string | null; tamanho?: number; titulo?: string }) {
  const d = (nome && DESENHOS[nome]) || DESENHOS.agachamento;
  const [a, b] = d.poses;
  const seta = d.seta?.(a, b);
  return (
    <svg viewBox="0 0 200 200" width={tamanho} height={tamanho} role="img" aria-label={titulo ?? d.titulo} className="shrink-0">
      <defs>
        <marker id="ponta" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#FF6B1A" />
        </marker>
      </defs>
      <rect x="0" y="0" width="200" height="200" rx="16" fill="#f3f4f6" />
      {d.cenario}
      <Corpo p={a} cor={CLARO} />
      {d.extra?.(a, true)}
      {d.equipamento?.(a)}
      <Corpo p={b} cor="#121417" />
      {d.extra?.(b, false)}
      {d.equipamento?.(b)}
      {seta && <Seta {...seta} />}
    </svg>
  );
}

export function tituloDoDesenho(nome?: string | null) {
  return (nome && DESENHOS[nome]?.titulo) || '';
}
