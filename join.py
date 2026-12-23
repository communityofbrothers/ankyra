# Puts a signed app back together from the official Electron download and the small parts, checking every file
import zipfile,hashlib,os,sys,json,zlib
Z=zipfile.ZipFile(sys.argv[1]); D=sys.argv[2]; man=json.load(open(D+'/list.json'))
for kind in sys.argv[3:]:
    root=f'signed/{kind}/Stow.app'
    for e in man[kind]:
        p=root+'/'+e['p']
        if 'dir' in e: os.makedirs(p,exist_ok=True); continue
        os.makedirs(os.path.dirname(p),exist_ok=True)
        if 'l' in e: os.symlink(e['l'],p); continue
        raw=zlib.decompress(open(D+'/'+e['d'],'rb').read()) if 'd' in e else b''; b=raw
        if 'z' in e:
            b=Z.read(e['z'])
            if 'ops' in e:
                o=b; out=bytearray(); i=k=0
                for t,n in e['ops']:
                    if t=='c': out+=o[i:i+n]
                    else: out+=raw[k:k+n]; k+=n
                    i+=n
                b=bytes(out)
        assert hashlib.sha256(b).hexdigest()==e['h'],p
        open(p,'wb').write(b); os.chmod(p,e['m'])
    print('joined',kind,len(man[kind]),'files, all correct')
