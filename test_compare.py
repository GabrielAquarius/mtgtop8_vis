import re
import requests
from bs4 import BeautifulSoup

s = requests.Session()
s.headers.update({
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    'Referer': 'https://mtgtop8.com/format?f=PAU'
})

# Pega o 1º arquétipo da página do Pauper
r1 = s.get('https://mtgtop8.com/format?f=PAU')
soup1 = BeautifulSoup(r1.text, 'html.parser')
arch_url = soup1.find('a', href=re.compile(r'^archetype\?'))['href']

# Abre a página 1 desse arquétipo
r2 = s.post(f"https://mtgtop8.com/{arch_url}&current_page=1", data={'current_page': '1'})
soup2 = BeautifulSoup(r2.text, 'html.parser')
form = soup2.find('form', attrs={'name': 'compare_decks'})

print("=== 1. ATRIBUTOS DO FORM ===")
print("Action:", form.get('action'), "| Method:", form.get('method'))

print("\n=== 2. INPUTS DAS 2 PRIMEIRAS LINHAS (hover_tr) ===")
linhas = form.find_all('tr', class_='hover_tr')
for i, tr in enumerate(linhas[:2]):
    print(f"Linha {i}:", tr.find_all('input'))

print("\n=== 3. OUTROS INPUTS FORA DAS LINHAS (DENTRO DO FORM) ===")
for inp in form.find_all('input'):
    if not inp.find_parent('tr', class_='hover_tr'):
        print("Input extra:", inp)

# Testa enviar como dicionário vs lista de tuplas
payload_dict = {}
payload_list = []
for tr in linhas:
    for inp in tr.find_all('input'):
        if inp.get('name'):
            payload_dict[inp.get('name')] = inp.get('value', '1')
            payload_list.append((inp.get('name'), inp.get('value', '1')))

r_comp = s.post('https://mtgtop8.com/compare', data=payload_list)
soup_comp = BeautifulSoup(r_comp.text, 'html.parser')

print("\n=== 4. RESPOSTA DO /compare ===")
print("Status:", r_comp.status_code, "| Tamanho HTML:", len(r_comp.text))
print("Qtd <div class='c2'>:", len(soup_comp.find_all('div', class_='c2')))
print("Qtd <div class='c1'>:", len(soup_comp.find_all('div', class_='c1')))
print("Classes de todas as <div> no compare:", set( tuple(d.get('class', [])) for d in soup_comp.find_all('div') ))