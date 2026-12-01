# -*- coding: utf-8 -*-
"""Gera js/dados.js (base do Stardew Valley 1.5 pt-BR) a partir dos arquivos do jogo.

Fontes: HuijiWiki/StardewValley-for-huijiWiki (unpack/*.pt-BR.json).
Uso: python tools/gerar_dados.py <saida.js>
"""
import json, io, sys, os

SRC = os.path.join(os.path.dirname(__file__), 'dados-brutos')
SAIDA = sys.argv[1]

def carrega(nome):
    with open(os.path.join(SRC, nome), encoding='utf-8') as f:
        return json.load(f)['content']

gift = carrega('NPCGiftTastes.pt-BR.json')
objs = carrega('ObjectInformation.pt-BR.json')
disp = carrega('NPCDispositions.pt-BR.json')
# 1.5 nao tem arquivo de armas em pt-BR; o de chapeus nao traz os ids reais.
# Gostos de NPC nunca citam arma/chapeu/bota, entao ficam de fora da base.

CATEGORIAS = ['Ama', 'Gosta', 'Neutro', 'Desgosta', 'Odeia']
SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
MESES = ['Primavera', 'Verão', 'Outono', 'Inverno']
MES_PT = {'spring': 'Primavera', 'summer': 'Verão', 'fall': 'Outono', 'winter': 'Inverno'}

# ---------------------------------------------------------------- itens
# tipo: 0 = objeto (ObjectInformation), 1 = arma, 2 = bota, 3 = chapéu
ITENS = {}
for k, v in objs.items():
    try:
        iid = int(k)
    except ValueError:
        continue
    if iid <= 0:
        continue
    p = str(v).split('/')
    if len(p) < 6:
        continue
    try:
        preco = int(p[1])
    except ValueError:
        preco = 0
    nome = p[4].strip()
    if not nome or preco < 0:
        continue
    cat = (p[3].strip().split(' ')[0] if p[3].strip() else '')
    ITENS[iid] = {'n': nome, 'p': preco, 'c': cat, 't': 0}


# Itens que o 1.5 citado na tabela de gostos mas que não vêm nesses arquivos.
EXTRAS = {
    374: 'Minhoca',
    650: 'Cristal de fada',
    655: 'Cristal de diamante',
    658: 'Cristal de ametista',
    662: 'Cristal de esmeralda',
    664: 'Cristal de rubi',
}
for iid, nome in EXTRAS.items():
    ITENS.setdefault(iid, {'n': nome, 'p': 0, 'c': 'Objeto', 't': 0})

def nome_item(iid):
    it = ITENS.get(iid)
    return it['n'] if it else ('Item %d' % iid)

def lista_ids(txt):
    out = []
    for t in str(txt or '').split():
        try:
            out.append(int(t))
        except ValueError:
            pass
    return out

# ---------------------------------------------------------------- universais
UNIV = {
    'Ama': lista_ids(gift.get('Universal_Love')),
    'Gosta': lista_ids(gift.get('Universal_Like')),
    'Neutro': lista_ids(gift.get('Universal_Neutral')),
    'Desgosta': lista_ids(gift.get('Universal_Dislike')),
    'Odeia': lista_ids(gift.get('Universal_Hate')),
}

# ---------------------------------------------------------------- npcs
NPCS = []
for nome_npc, raw in gift.items():
    if nome_npc.startswith('Universal'):
        continue
    campos = str(raw).split('/')
    gostos = {}
    for i, cat in enumerate(CATEGORIAS):
        gostos[cat] = lista_ids(campos[1 + i * 2]) if len(campos) > 1 + i * 2 else []
    d = disp.get(nome_npc, '')
    pd = d.split('/') if d else []
    aniv_dia = ''
    aniv_mes = ''
    if len(pd) > 8 and pd[8].strip():
        partes = pd[8].strip().split(' ')
        if len(partes) == 2:
            aniv_mes = MES_PT.get(partes[0], '')
            aniv_dia = partes[1]
    NPCS.append({
        'n': nome_npc,
        'aniv': (aniv_dia + '/' + aniv_mes) if aniv_dia else '',
        'mora': pd[7].strip() if len(pd) > 7 else '',
        'casavel': bool(len(pd) > 6 and 'datar' in pd[6]),
        'g': {c: gostos[c] for c in CATEGORIAS},
    })
NPCS.sort(key=lambda x: x['n'])

def categoria_efetiva(npc, iid):
    """Gosto individual vence o universal, como no jogo."""
    for cat in CATEGORIAS:
        if iid in npc['g'][cat]:
            return cat
    for cat in CATEGORIAS:
        if iid in UNIV[cat]:
            return cat
    return 'Neutro'

# ---------------------------------------------------------------- saida
def js(o):
    return json.dumps(o, ensure_ascii=False, separators=(',', ':'))

buf = io.StringIO()
buf.write('/* Base do Stardew Valley 1.5 (pt-BR).\n')
buf.write('   GERADO por tools/gerar_dados.py a partir dos arquivos de dados do jogo.\n')
buf.write('   Nao editar a mao. */\n')
buf.write('window.SDV = ')
buf.write(js({
    'versao': '1.5 pt-BR',
    'categorias': CATEGORIAS,
    'semana': SEMANA,
    'meses': MESES,
    'universais': {c: UNIV[c] for c in CATEGORIAS},
    'npcs': NPCS,
    'itens': {str(i): it for i, it in sorted(ITENS.items())},
}))
buf.write(';\n')

with open(SAIDA, 'w', encoding='utf-8', newline='\n') as f:
    f.write(buf.getvalue())

print('NPCs:', len(NPCS), '| itens:', len(ITENS))
print('universais:', {c: len(v) for c, v in UNIV.items()})
ab = [n for n in NPCS if n['n'] == 'Abigail'][0]
print('Abigail:', ab['aniv'], [nome_item(i) for i in ab['g']['Ama']])
