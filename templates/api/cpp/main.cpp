#include <charconv>
#include <cstdlib>
#include <iostream>
#include <string_view>

#include <httplib.h>

int main() {
    const char* env_port = std::getenv("PORT");
    const std::string_view port_text = env_port ? env_port : "8080";
    int port = 0;
    const auto end = port_text.data() + port_text.size();
    const auto parsed = std::from_chars(port_text.data(), end, port);
    if (parsed.ec != std::errc{} || parsed.ptr != end || port < 1 || port > 65535) {
        std::cerr << "PORT must be an integer between 1 and 65535.\n";
        return 1;
    }

    httplib::Server server;
    server.Get("/health", [](const httplib::Request&, httplib::Response& response) {
        response.set_content(R"({"status":"ok"})", "application/json");
    });
    server.Get("/ready", [](const httplib::Request&, httplib::Response& response) {
        response.set_content(R"({"status":"ready"})", "application/json");
    });
    if (!server.bind_to_port("127.0.0.1", port)) {
        std::cerr << "Could not bind Suzume API to port " << port << ".\n";
        return 1;
    }
    std::cout << "Suzume API listening on http://127.0.0.1:" << port << std::endl;
    return server.listen_after_bind() ? 0 : 1;
}
