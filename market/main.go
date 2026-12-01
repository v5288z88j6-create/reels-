// Marketim sunucusu: index.html'i sunar ve market verisini tek bir dosyada (veri.json) saklar.
// Aynı ağdaki tüm bilgisayarlar aynı veriyi görür ve değiştirebilir.
package main

import (
	"bufio"
	_ "embed"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"
)

//go:embed index.html
var embeddedHTML []byte

type store struct {
	Rev  int64           `json:"rev"`
	Data json.RawMessage `json:"data"`
}

var (
	mu         sync.Mutex
	state      store
	dir        string
	pin        string
	lastBackup time.Time
)

func fatal(msg string) {
	fmt.Println("\nHATA:", msg)
	fmt.Println("Kapatmak için Enter'a basın...")
	bufio.NewReader(os.Stdin).ReadString('\n')
	os.Exit(1)
}

func load() {
	b, err := os.ReadFile(filepath.Join(dir, "veri.json"))
	if err != nil {
		return
	}
	if err := json.Unmarshal(b, &state); err != nil {
		fatal("veri.json okunamadı: " + err.Error())
	}
}

func writeFileAtomic(path string, b []byte) error {
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func persist() error {
	b, err := json.Marshal(state)
	if err != nil {
		return err
	}
	if err := writeFileAtomic(filepath.Join(dir, "veri.json"), b); err != nil {
		return err
	}
	// Günlük yedek (dakikada en fazla bir kez), son 60 gün saklanır.
	if time.Since(lastBackup) > time.Minute {
		lastBackup = time.Now()
		bd := filepath.Join(dir, "yedek")
		os.MkdirAll(bd, 0o755)
		writeFileAtomic(filepath.Join(bd, "veri-"+time.Now().Format("2006-01-02")+".json"), b)
		ents, _ := os.ReadDir(bd)
		var names []string
		for _, e := range ents {
			if strings.HasPrefix(e.Name(), "veri-") && strings.HasSuffix(e.Name(), ".json") {
				names = append(names, e.Name())
			}
		}
		sort.Strings(names)
		for len(names) > 60 {
			os.Remove(filepath.Join(bd, names[0]))
			names = names[1:]
		}
	}
	return nil
}

func jsonOut(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	json.NewEncoder(w).Encode(v)
}

func authed(w http.ResponseWriter, r *http.Request) bool {
	if pin == "" || r.Header.Get("X-Pin") == pin {
		return true
	}
	jsonOut(w, 401, map[string]string{"error": "sifre"})
	return false
}

func apiData(w http.ResponseWriter, r *http.Request) {
	if !authed(w, r) {
		return
	}
	switch r.Method {
	case http.MethodGet:
		mu.Lock()
		defer mu.Unlock()
		jsonOut(w, 200, state)
	case http.MethodPut:
		var in struct {
			Rev  int64           `json:"rev"`
			Data json.RawMessage `json:"data"`
		}
		body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 128<<20))
		if err != nil || json.Unmarshal(body, &in) != nil || len(in.Data) == 0 {
			jsonOut(w, 400, map[string]string{"error": "gecersiz veri"})
			return
		}
		mu.Lock()
		defer mu.Unlock()
		if in.Rev != state.Rev {
			jsonOut(w, 409, state) // başka bilgisayar daha yeni kaydetmiş
			return
		}
		prev := state
		state.Rev++
		state.Data = in.Data
		if err := persist(); err != nil {
			state = prev
			jsonOut(w, 500, map[string]string{"error": err.Error()})
			return
		}
		jsonOut(w, 200, map[string]int64{"rev": state.Rev})
	default:
		http.Error(w, "method", 405)
	}
}

func apiRev(w http.ResponseWriter, r *http.Request) {
	if !authed(w, r) {
		return
	}
	mu.Lock()
	defer mu.Unlock()
	jsonOut(w, 200, map[string]int64{"rev": state.Rev})
}

func index(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" && r.URL.Path != "/index.html" {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	if b, err := os.ReadFile(filepath.Join(dir, "index.html")); err == nil {
		w.Write(b) // yanındaki index.html varsa onu kullan (güncelleme kolaylığı)
		return
	}
	w.Write(embeddedHTML)
}

func openBrowser(url string) {
	switch runtime.GOOS {
	case "windows":
		exec.Command("rundll32", "url.dll,FileProtocolHandler", url).Start()
	case "darwin":
		exec.Command("open", url).Start()
	default:
		exec.Command("xdg-open", url).Start()
	}
}

func main() {
	port := flag.Int("port", 8080, "dinlenecek port")
	flag.StringVar(&pin, "sifre", os.Getenv("MARKET_SIFRE"), "isteğe bağlı erişim şifresi")
	noOpen := flag.Bool("tarayici-acma", false, "tarayıcıyı otomatik açma")
	flag.Parse()

	exe, err := os.Executable()
	if err != nil {
		dir, _ = os.Getwd()
	} else {
		dir = filepath.Dir(exe)
	}
	if d := os.Getenv("MARKET_DIR"); d != "" {
		dir = d
	}
	load()

	mux := http.NewServeMux()
	mux.HandleFunc("/api/data", apiData)
	mux.HandleFunc("/api/rev", apiRev)
	mux.HandleFunc("/", index)

	ln, err := net.Listen("tcp", fmt.Sprintf(":%d", *port))
	if err != nil {
		fatal(fmt.Sprintf("%d portu kullanılamıyor (program zaten açık olabilir): %v", *port, err))
	}
	fmt.Println("=== Marketim sunucusu çalışıyor ===")
	fmt.Println("Bu bilgisayarda  : http://localhost:" + fmt.Sprint(*port))
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		if ipn, ok := a.(*net.IPNet); ok && !ipn.IP.IsLoopback() && ipn.IP.To4() != nil {
			fmt.Printf("Diğer bilgisayar : http://%s:%d   (aynı ağdaki tarayıcıya yazın)\n", ipn.IP, *port)
		}
	}
	fmt.Println("Veri dosyası     :", filepath.Join(dir, "veri.json"))
	if pin != "" {
		fmt.Println("Erişim şifresi   : açık")
	}
	fmt.Println("\nBu pencereyi KAPATMAYIN; kapanırsa diğer bilgisayarlar veriye ulaşamaz.")
	if !*noOpen {
		go func() { time.Sleep(500 * time.Millisecond); openBrowser(fmt.Sprintf("http://localhost:%d", *port)) }()
	}
	log.SetFlags(0)
	if err := http.Serve(ln, mux); err != nil {
		fatal(err.Error())
	}
}
