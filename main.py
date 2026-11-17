import os
import re
import json
import time
import requests
from bs4 import BeautifulSoup
import pandas as pd
from threat_dict import aplicar_threat_type

# Exatamente os mesmos headers do test_compare.py que retornou Status 200
HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': 'https://mtgtop8.com/format?f=PAU'
}
BASE_URL = 'https://mtgtop8.com/'

session = requests.Session()
session.headers.update(HEADERS)


def req_segura(metodo, url, **kwargs):
    """Wrapper simples e direto com reconexão automática se a rede piscar."""
    kwargs.setdefault('timeout', 30)
    for tentativa in range(1, 5):
        try:
            if metodo == 'GET':
                resp = session.get(url, **kwargs)
            else:
                resp = session.post(url, **kwargs)
            
            if resp.status_code == 200:
                return resp
            else:
                print(f" [Status HTTP {resp.status_code} na tentativa {tentativa}] ", end="", flush=True)
                time.sleep(2 * tentativa)
        except Exception as e:
            print(f" [Oscilação {e.__class__.__name__} na tentativa {tentativa}] ", end="", flush=True)
            time.sleep(2 * tentativa)
    return None


def normalizar_rank(rank_str):
    r = str(rank_str).strip()
    if not r:
        return "Outros", 99, False

    if '-' in r:
        partes = r.split('-')
        fim = int(partes[1]) if len(partes) > 1 and partes[1].isdigit() else 99
    elif r.isdigit():
        fim = int(r)
    else:
        return r, 99, False

    is_top8 = fim <= 8

    if fim == 1:
        grupo = "1º"
    elif fim == 2:
        grupo = "2º"
    elif fim <= 4:
        grupo = "Top 4"
    elif fim <= 8:
        grupo = "Top 8"
    elif fim <= 16:
        grupo = "Top 16"
    elif fim <= 32:
        grupo = "Top 32"
    else:
        grupo = "Outros"

    return grupo, fim, is_top8


def extrair_visao_macro(soup):
    macro_dict = {}
    archetype_links = []
    current_macro = None
    
    elementos = soup.find_all(
        lambda tag: tag.name == 'div' and (
            'meta_arch' in tag.get('class', []) or 
            ('hover_tr' in tag.get('class', []) and tag.find('a', href=re.compile(r'^archetype\?')))
        )
    )
    
    for el in elementos:
        if 'meta_arch' in el.get('class', []):
            texto = el.get_text(strip=True)
            match = re.match(r'^([A-Za-z]+)', texto)
            if match:
                current_macro = match.group(1).upper()
                if current_macro not in macro_dict:
                    macro_dict[current_macro] = []
        else:
            if not current_macro:
                continue
            a_tag = el.find('a', href=re.compile(r'^archetype\?'))
            if a_tag:
                nome_deck = a_tag.get_text(strip=True)
                href = a_tag['href']
                
                s14_divs = el.find_all('div', class_='S14')
                percentual = "0%"
                for div in s14_divs:
                    txt = div.get_text(strip=True)
                    if '%' in txt:
                        percentual = txt.replace(' ', '')
                        break
                
                macro_dict[current_macro].append((nome_deck, percentual))
                archetype_links.append((current_macro, nome_deck, href))
                
    return macro_dict, archetype_links


def parse_compare_decks_completo(
    html_compare, ordered_player_keys, 
    decks_main_t2, decks_side_t2, decks_total_t2, 
    dict_categorias_tabela3
):
    soup = BeautifulSoup(html_compare, 'html.parser')
    current_category = "OTHER SPELLS"
    
    valid_categories = {
        'LANDS', 'CREATURES', 'OTHER SPELLS', 'INSTANTS and SORC.', 
        'ARTIFACTS', 'ENCHANTMENTS', 'PLANESWALKERS', 'SIDEBOARDS'
    }
    
    num_players = len(ordered_player_keys)
    cartas_lidas = 0
    
    elementos = soup.find_all(
        lambda tag: (
            (tag.name == 'td' and tag.get_text(strip=True) in valid_categories and 'S12' not in tag.get('class', []))
            or (tag.name == 'div' and 'c2' in tag.get('class', []))
        )
    )
    
    for el in elementos:
        if el.name == 'td':
            current_category = el.get_text(strip=True)
            continue
            
        card_name = el.get_text(strip=True)
        if not card_name:
            continue
            
        tr_pai = el.find_parent('tr')
        if not tr_pai:
            continue
            
        tds = tr_pai.find_all('td', recursive=False)
        if len(tds) < 3:
            tds = tr_pai.find_all('td')
            
        cartas_lidas += 1
        
        if card_name not in dict_categorias_tabela3 or (
            dict_categorias_tabela3[card_name] == 'SIDEBOARDS' and current_category != 'SIDEBOARDS'
        ):
            dict_categorias_tabela3[card_name] = current_category
            
        tds_jogadores = tds[2 : 2 + num_players]
        is_sideboard = (current_category == 'SIDEBOARDS')
        
        for player_key, td_qty in zip(ordered_player_keys, tds_jogadores):
            if player_key is None:
                continue
            txt_qty = td_qty.get_text(strip=True)
            if txt_qty.isdigit():
                qtd = int(txt_qty)
                if qtd > 0:
                    if player_key not in decks_total_t2:
                        decks_total_t2[player_key] = {}
                        decks_main_t2[player_key] = {}
                        decks_side_t2[player_key] = {}
                        
                    decks_total_t2[player_key][card_name] = (
                        decks_total_t2[player_key].get(card_name, 0) + qtd
                    )
                    if is_sideboard:
                        decks_side_t2[player_key][card_name] = (
                            decks_side_t2[player_key].get(card_name, 0) + qtd
                        )
                    else:
                        decks_main_t2[player_key][card_name] = (
                            decks_main_t2[player_key].get(card_name, 0) + qtd
                        )
                        
    return cartas_lidas


def montar_chave_unica(player_name, event_name, date_str, chaves_existentes):
    partes_data = date_str.split('/')
    data_curta = f"{partes_data[0]}/{partes_data[1]}" if len(partes_data) >= 2 else date_str
    
    chave_base = f"{player_name} | {event_name} | {data_curta}"
    chave_final = chave_base
    contador = 2
    
    while chave_final in chaves_existentes:
        chave_final = f"{chave_base} #{contador}"
        contador += 1
        
    return chave_final


def extrair_arquetipo(
    macro_cat, arch_name, arch_url, 
    decks_ja_vistos, chaves_existentes, 
    decks_main_t2, decks_side_t2, decks_total_t2, 
    dict_categorias_tabela3
):
    tabela1_linhas = []
    pagina_atual = 1
    
    while True:
        # Exatamente igual ao r2 do test_compare.py
        url = f"{BASE_URL}{arch_url}&current_page={pagina_atual}"
        print(f"  -> Extraindo [{macro_cat}] {arch_name} - Página {pagina_atual}...", end=" ", flush=True)
        
        resp = req_segura('POST', url, data={'current_page': str(pagina_atual)})
        if not resp:
            print("[Falha ao carregar página]")
            break
            
        soup = BeautifulSoup(resp.text, 'html.parser')
        form = soup.find('form', attrs={'name': 'compare_decks'})
        if not form:
            print("[Sem form compare_decks]")
            break
            
        linhas_tr = form.find_all('tr', class_='hover_tr')
        if not linhas_tr:
            print("[Sem linhas hover_tr]")
            break
            
        novos_decks_na_pagina = 0
        payload_compare = []
        ordered_player_keys = []
        
        for tr in linhas_tr:
            tds = tr.find_all('td')
            if len(tds) < 7:
                continue
                
            hidden = tr.find('input', attrs={'type': 'hidden'})
            if not hidden:
                continue
                
            deck_id = hidden.get('value', '').strip()
            if not deck_id:
                continue
                
            # Copia todos os inputs da linha exatamente como no test_compare.py
            for inp in tr.find_all('input'):
                if inp.get('name'):
                    payload_compare.append((inp.get('name'), inp.get('value', '1')))
                
            if deck_id in decks_ja_vistos:
                ordered_player_keys.append(None)
                continue
                
            decks_ja_vistos.add(deck_id)
            novos_decks_na_pagina += 1
            
            deck_name = tds[1].get_text(strip=True)
            player_name = tds[2].get_text(strip=True)
            event_name = tds[3].get_text(strip=True)
            rank_raw = tds[5].get_text(strip=True)
            date_full = tds[6].get_text(strip=True)
            
            rank_group, rank_num, is_top8 = normalizar_rank(rank_raw)
            
            col_key = montar_chave_unica(player_name, event_name, date_full, chaves_existentes)
            chaves_existentes.add(col_key)
            ordered_player_keys.append(col_key)
            
            tabela1_linhas.append({
                'Player_ID': col_key,
                'Macro_Archetype': macro_cat,
                'Archetype': arch_name,
                'Sub_Archetype': deck_name,
                'Player': player_name,
                'Event': event_name,
                'Rank': rank_raw,
                'Rank_Group': rank_group,
                'Rank_Num': rank_num,
                'Is_Top8': is_top8,
                'Date': date_full
            })
            
        if novos_decks_na_pagina == 0:
            print("(0 novos decks)")
            break
            
        if payload_compare:
            compare_url = f"{BASE_URL}compare"
            time.sleep(0.5)
            # Exatamente igual ao r_comp do test_compare.py
            resp_compare = req_segura('POST', compare_url, data=payload_compare)
            if resp_compare:
                qtd_lidas = parse_compare_decks_completo(
                    resp_compare.text, 
                    ordered_player_keys, 
                    decks_main_t2, decks_side_t2, decks_total_t2, 
                    dict_categorias_tabela3
                )
                print(f"[Compare OK: {qtd_lidas} linhas de cartas lidas]")
            else:
                print("[Erro HTTP definitivo no Compare]")
                
        proxima_pag = pagina_atual + 1
        tem_proxima = soup.find('div', class_='Nav_norm', onclick=re.compile(rf'PageSubmit_arch\({proxima_pag}\)'))
        if tem_proxima:
            pagina_atual = proxima_pag
            time.sleep(0.5)
        else:
            break
            
    return tabela1_linhas


def carregar_tabela3_existente(caminho_csv):
    dict_categorias = {}
    dict_ids = {}
    proximo_id = 1
    
    if os.path.exists(caminho_csv):
        try:
            df_existente = pd.read_csv(caminho_csv)
            for _, row in df_existente.iterrows():
                card = str(row['Card'])
                cat = str(row['Category'])
                cid = int(row['Card_ID'])
                dict_categorias[card] = cat
                dict_ids[card] = cid
                if cid >= proximo_id:
                    proximo_id = cid + 1
            print(f"Tabela 3 existente carregada ({len(dict_categorias)} cartas já cadastradas).")
        except Exception as e:
            print(f"Aviso ao ler Tabela 3 antiga: {e}. Criando uma nova.")
            
    return dict_categorias, dict_ids, proximo_id


def salvar_matriz_jogadores(dicionario_decks, indice_cartas, colunas_jogadores, dict_card_ids, nome_arquivo):
    df = pd.DataFrame.from_dict(dicionario_decks, orient='columns')
    df = df.reindex(index=indice_cartas, columns=colunas_jogadores, fill_value=0).fillna(0).astype(int)
    df.index.name = 'Card'
    df = df.reset_index()
    df.insert(0, 'Card_ID', df['Card'].map(dict_card_ids))
    df = df.sort_values(by='Card_ID')
    df.to_csv(nome_arquivo, index=False, encoding='utf-8-sig')
    print(f"  [OK] '{nome_arquivo}' salvo! ({df.shape[0]} cartas x {df.shape[1] - 2} jogadores)")
    return df


def gerar_tabela4_estatisticas(df_tabela1, df_main, df_side, df_tabela3):
    df_m = df_main.set_index(['Card_ID', 'Card'])
    df_s = df_side.set_index(['Card_ID', 'Card'])
    
    mapa_cat = df_tabela3.set_index('Card_ID')['Category'].to_dict()
    mapa_threat = df_tabela3.set_index('Card_ID')['Threat_Type'].to_dict()
    
    resultados = []
    
    for arch_name, grupo in df_tabela1.groupby('Archetype'):
        jogadores = [p for p in grupo['Player_ID'].tolist() if p in df_m.columns]
        total_decks = len(jogadores)
        if total_decks == 0:
            continue
            
        m_arq = df_m[jogadores]
        s_arq = df_s[jogadores]
        
        only_main = ((m_arq > 0) & (s_arq == 0)).sum(axis=1)
        only_side = ((m_arq == 0) & (s_arq > 0)).sum(axis=1)
        split_decks = ((m_arq > 0) & (s_arq > 0)).sum(axis=1)
        total_playing = only_main + only_side + split_decks
        
        avg_main = m_arq.sum(axis=1) / total_decks
        avg_side = s_arq.sum(axis=1) / total_decks
        
        df_arch = pd.DataFrame({
            'Archetype': arch_name,
            'Total_Decks_Archetype': total_decks,
            'Only_Main_Decks': only_main,
            'Only_Side_Decks': only_side,
            'Split_Decks': split_decks,
            'Total_Decks_Playing': total_playing,
            'Freq_Main_Only_%': (only_main / total_decks * 100).round(1),
            'Freq_Side_Only_%': (only_side / total_decks * 100).round(1),
            'Freq_Split_%': (split_decks / total_decks * 100).round(1),
            'Avg_Main_Copies': avg_main.round(2),
            'Avg_Side_Copies': avg_side.round(2)
        }).reset_index()
        
        df_arch = df_arch[df_arch['Total_Decks_Playing'] > 0].copy()
        df_arch['Category'] = df_arch['Card_ID'].map(mapa_cat)
        df_arch['Threat_Type'] = df_arch['Card_ID'].map(mapa_threat)
        
        resultados.append(df_arch)
        
    if resultados:
        df_final = pd.concat(resultados, ignore_index=True)
        df_final.to_csv('tabela4_estatisticas_arquetipos.csv', index=False, encoding='utf-8-sig')
        print(f"  [OK] 'tabela4_estatisticas_arquetipos.csv' gerada! ({len(df_final)} linhas)")


def main():
    print("Acessando página principal do Pauper...")
    resp = req_segura('GET', f"{BASE_URL}format?f=PAU")
    if not resp:
        print("Erro ao acessar o MTGTop8. Verifique sua conexão.")
        return
        
    soup = BeautifulSoup(resp.text, 'html.parser')
    
    # 1. Extrair e salvar JSON Macro
    macro_dict, archetype_links = extrair_visao_macro(soup)
    with open('meta_macro_pauper.json', 'w', encoding='utf-8') as f:
        json.dump(macro_dict, f, ensure_ascii=False, indent=4)
    print("Arquivo 'meta_macro_pauper.json' atualizado!")
        
    # 2. Carregar Tabela 3 existente
    arquivo_tabela3 = 'tabela3_categorias_cartas.csv'
    dict_categorias_tabela3, dict_card_ids, proximo_id = carregar_tabela3_existente(arquivo_tabela3)
    
    todas_linhas_tabela1 = []
    decks_main_t2 = {}
    decks_side_t2 = {}
    decks_total_t2 = {}
    decks_ja_vistos = set()
    chaves_existentes = set()
    
    # 3. Extrair todos os arquétipos
    for macro_cat, arch_name, arch_url in archetype_links:
        linhas_t1 = extrair_arquetipo(
            macro_cat, arch_name, arch_url, 
            decks_ja_vistos, chaves_existentes, 
            decks_main_t2, decks_side_t2, decks_total_t2, 
            dict_categorias_tabela3
        )
        todas_linhas_tabela1.extend(linhas_t1)
        
    # 4. Atribuir Card_ID para novas cartas descobertas nesta execução
    for card_name in sorted(dict_categorias_tabela3.keys()):
        if card_name not in dict_card_ids:
            dict_card_ids[card_name] = proximo_id
            proximo_id += 1
            
    # 5. Salvar Tabela 1
    df_tabela1 = pd.DataFrame(todas_linhas_tabela1)
    df_tabela1.to_csv('tabela1_decks_pauper.csv', index=False, encoding='utf-8-sig')
    print(f"\n  [OK] 'tabela1_decks_pauper.csv' gerada! Total de decks únicos: {len(df_tabela1)}")
    
    # 6. Salvar Tabela 3
    linhas_t3 = [
        {'Card_ID': dict_card_ids[card], 'Card': card, 'Category': cat}
        for card, cat in dict_categorias_tabela3.items()
    ]
    df_tabela3 = pd.DataFrame(linhas_t3, columns=['Card_ID', 'Card', 'Category'])
    if not df_tabela3.empty:
        df_tabela3 = df_tabela3.sort_values(by='Card_ID')
    df_tabela3 = aplicar_threat_type(df_tabela3, valor_padrao="None")
    df_tabela3.to_csv(arquivo_tabela3, index=False, encoding='utf-8-sig')
    print(f"  [OK] '{arquivo_tabela3}' atualizada! Total de cartas únicas: {len(df_tabela3)}")

    # 7. Salvar Tabelas 2 (Total, Main e Side) + Tabela 4
    todas_cartas_vistas = sorted(list(dict_categorias_tabela3.keys()))
    todos_jogadores_vistos = [linha['Player_ID'] for linha in todas_linhas_tabela1 if linha['Player_ID'] in decks_total_t2]
    
    if decks_total_t2 and todas_cartas_vistas:
        df_total = salvar_matriz_jogadores(
            decks_total_t2, todas_cartas_vistas, todos_jogadores_vistos, 
            dict_card_ids, 'tabela2_cartas_por_jogador.csv'
        )
        df_main = salvar_matriz_jogadores(
            decks_main_t2, todas_cartas_vistas, todos_jogadores_vistos, 
            dict_card_ids, 'tabela2_main_por_jogador.csv'
        )
        df_side = salvar_matriz_jogadores(
            decks_side_t2, todas_cartas_vistas, todos_jogadores_vistos, 
            dict_card_ids, 'tabela2_side_por_jogador.csv'
        )
        
        gerar_tabela4_estatisticas(df_tabela1, df_main, df_side, df_tabela3)


if __name__ == '__main__':
    main()