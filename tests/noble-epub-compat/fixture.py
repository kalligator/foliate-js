from pathlib import Path
from zipfile import ZipFile, ZIP_STORED, ZIP_DEFLATED
import sys
dir=Path(sys.argv[1])
NS='http://www.idpf.org/2007/opf'
DC='http://purl.org/dc/elements/1.1/'
XHTML='http://www.w3.org/1999/xhtml'
CTS='urn:oasis:names:tc:opendocument:xmlns:container'
def xhtml(content):
    return f'<?xml version="1.0" encoding="UTF-8"?><html xmlns="{XHTML}"><head><title>Synthetic</title></head><body>{content}</body></html>'
def make(name,metadata,version,items,chapters,opf_path='OEBPS/book.opf',ncx=False):
    entries = []
    for id,href,mtype,props in items:
        entries.append(f'<item id="{id}" href="{href}" media-type="{mtype}" {props}/>')
    manifest=''.join(entries)
    spine=''.join(f'<itemref idref="{id}"/>' for id,href,mtype,props in items if id not in ('nav','ncx','css'))
    opf=f'<package xmlns="{NS}" xmlns:dc="{DC}" version="{version}" unique-identifier="bookid"><metadata>{metadata}</metadata><manifest>{manifest}</manifest><spine {"toc=\"ncx\"" if ncx else ""}>{spine}</spine></package>'
    with ZipFile(dir/name,'w') as z:
        z.writestr('mimetype','application/epub+zip',compress_type=ZIP_STORED)
        z.writestr('META-INF/container.xml',f'<container xmlns="{CTS}" version="1.0"><rootfiles><rootfile full-path="{opf_path}" media-type="application/oebps-package+xml"/></rootfiles></container>',compress_type=ZIP_DEFLATED)
        z.writestr(opf_path,opf,compress_type=ZIP_DEFLATED)
        for k,v in chapters.items():
            z.writestr('OEBPS/'+k,v,compress_type=ZIP_DEFLATED)
common='<dc:title>Fixture title</dc:title><dc:identifier id="bookid">urn:uuid:synthetic</dc:identifier><dc:language>el</dc:language>'
mime='application/xhtml+xml'
for version in ('2.0','3.0'):
    make('legacy-mime-'+version+'.epub',common,version,[('first','one.xhtml',mime,''),('legacy','legacy.xhtml','text/x-oeb1-document',''),('css','resource%23.css','text/css','')],{'one.xhtml':xhtml('<h1>Ordinary</h1>'),'legacy.xhtml':xhtml('<h1 id="legacy">Legacy content</h1><p>Not raw markup</p>').replace('</head>','<link rel="stylesheet" href="resource%23.css"/></head>'),'resource#.css':'h1 {color: rgb(12, 34, 56);}'})
wrapper='<dc-metadata>'+common+'<dc:creator>Author name</dc:creator></dc-metadata><x-metadata><meta name="calibre:title_sort" content="Legacy sort"/></x-metadata>'
make('metadata.epub',wrapper,'2.0',[('first','one.xhtml',mime,'')],{'one.xhtml':xhtml('<h1>Metadata fixture</h1>')})
modern='<dc:title id="sub">Subtitle</dc:title><meta refines="#sub" property="title-type">subtitle</meta><dc:title id="title">Main title</dc:title><meta refines="#title" property="title-type">main</meta><meta refines="#title" property="file-as">Modern sort</meta><dc:identifier id="bookid">urn:uuid:synthetic</dc:identifier><dc:language>en</dc:language><meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>'
make('modern.epub',modern,'3.0',[('first','one.xhtml',mime,'')],{'one.xhtml':xhtml('<p>Modern fixture</p>')})
items=[('normal','normal.xhtml',mime,''),('hash','extra%231.xhtml',mime,''),('percent','extra%25231.xhtml',mime,''),('unicode','%CE%B1%20%CE%B2.xhtml',mime,''),('literalspace','space%2520.xhtml',mime,''),('bad','extra%2F1.xhtml',mime,'linear="no"'),('nav','nav.xhtml',mime,'properties="nav"')]
nav=xhtml('<nav xmlns:epub="http://www.idpf.org/2007/ops" epub:type="toc"><ol><li><a href="extra%231.xhtml#target">Hash</a></li><li><a href="extra%25231.xhtml#target">Percent</a></li><li><a href="%CE%B1%20%CE%B2.xhtml#target">Unicode</a></li><li><a href="space%2520.xhtml#target">Literal percent</a></li></ol></nav>')
chapters={'normal.xhtml':xhtml('<a id="link" href="extra%231.xhtml#target">Jump</a>'),'extra#1.xhtml':xhtml('<h1 id="target">Literal hash</h1>'),'extra%231.xhtml':xhtml('<h1 id="target">Literal percent</h1>'),'α β.xhtml':xhtml('<h1 id="target">Unicode space</h1>'),'space%20.xhtml':xhtml('<h1 id="target">Literal space escape</h1>'),'extra/1.xhtml':xhtml('<h1>Must not alias encoded slash</h1>'),'nav.xhtml':nav}
make('paths.epub',common,'3.0',items,chapters)
make('opf-path.epub',common,'3.0',items,chapters,opf_path='OEBPS/book#%.opf')
