"""Rebuild the US sector membership lookup from the managers' dated holdings."""
import datetime
import io
import json
import re
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

funds = {'XLC':'Коммуникации','XLY':'Потребительские товары циклического спроса','XLP':'Товары первой необходимости','XLE':'Энергетика','XLF':'Финансы','XLV':'Здравоохранение','XLI':'Промышленность','XLB':'Материалы','XLRE':'Недвижимость','XLK':'Информационные технологии','XLU':'Коммунальные услуги'}
membership, sources = {}, {}
for fund in funds:
    url = f'https://www.ssga.com/library-content/products/fund-data/etfs/us/holdings-daily-us-en-{fund.lower()}.xlsx'
    with urllib.request.urlopen(url,timeout=20) as response:
        book=zipfile.ZipFile(io.BytesIO(response.read()))
    strings=[''.join(n.itertext()) for n in ET.fromstring(book.read('xl/sharedStrings.xml'))]
    rows=ET.fromstring(book.read('xl/worksheets/sheet1.xml')).findall('.//{*}row')
    def cells(row):
        return {re.sub(r'\d+', '',c.get('r')):strings[int(c.findtext('{*}v'))] if c.get('t')=='s' else c.findtext('{*}v') for c in row.findall('{*}c')}
    stamp=next(cells(row)['B'] for row in rows if cells(row).get('A')=='Holdings:')
    day=datetime.datetime.strptime(stamp,'As of %d-%b-%Y').date().isoformat()
    sources[fund]={'sector':funds[fund],'asOf':day,'url':url}
    for row in rows:
        item=cells(row)
        symbol=(item.get('B') or '').replace('/','.')
        if re.fullmatch(r'[A-Z][A-Z.\-]{0,8}',symbol) and re.fullmatch(r'[A-Z0-9]{9}',item.get('C') or '') and item.get('H')=='USD':
            if symbol in membership and membership[symbol]!=fund: raise ValueError(f'Conflicting classification for {symbol}')
            membership[symbol]=fund
if len(membership)<400: raise ValueError('Incomplete fund constituents')
Path('src/data/sectorMembership.json').write_text(json.dumps({'sources':sources,'members':membership},ensure_ascii=False,sort_keys=True))
print('Classified securities:',len(membership))
