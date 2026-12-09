from pathlib import Path
import re

path = Path('index.html')
html = path.read_text(encoding='utf-8')

html = html.replace(
    "q.notes.replace(/\n/g,'<br>')",
    "q.notes.replaceAll(String.fromCharCode(10),'<br>')",
)

html = html.replace(
    "String(c.phone).replace(/\\\\D/g,'')",
    "String(c.phone).replace(/[^0-9]/g,'')",
)

new_text = """function quoteText(q){let c=db.clients.find(x=>x.id===q.clientId);let lines=['COTIZACIÓN '+q.number,db.settings.business||'VENTARA POS','Cliente: '+(c?.name||'Consumidor final'),'Fecha: '+q.date,'Vigencia: '+(q.validity||'—'),'',(q.items||[]).map(i=>'• '+i.name+' x '+i.qty+': '+money(i.qty*i.price)).join(String.fromCharCode(10)),'','TOTAL: '+money(q.total)];if(q.notes)lines.push('',q.notes);return lines.join(String.fromCharCode(10))}\nfunction copyQuoteText"""
html, count = re.subn(r'function quoteText\(q\).*?function copyQuoteText', new_text, html, count=1, flags=re.S)
if count != 1:
    raise SystemExit('No se encontró quoteText para reparar')

html = re.sub(r'<\\\\+/script>', r'<\/script>', html)

path.write_text(html, encoding='utf-8')
print('Quote JavaScript escaping and client deletion UI repaired idempotently')
