package main

import (
	"log"
	"net"
	"net/http"
	"os"
	"strconv"
	"time"
)

func status(value string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(value))
	}
}

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	number, err := strconv.Atoi(port)
	if err != nil || number < 1 || number > 65535 {
		log.Fatal("PORT must be an integer between 1 and 65535.")
	}
	routes := http.NewServeMux()
	routes.HandleFunc("GET /health", status(`{"status":"ok"}`))
	routes.HandleFunc("GET /ready", status(`{"status":"ready"}`))
	server := &http.Server{
		Addr:              net.JoinHostPort("127.0.0.1", port),
		Handler:           routes,
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Printf("Suzume API listening on %s", server.Addr)
	log.Fatal(server.ListenAndServe())
}
