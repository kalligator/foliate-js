import http.server,os,sys
os.chdir(sys.argv[1])
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
print(s.server_port,flush=True)
s.serve_forever()
