// Fælles hjælpefunktioner til bookinger og bookinganmodninger.
const MercBooking = (() => {
    // Fjerner det aktuelle login og sender brugeren til login-siden.
    function redirectToLogin() {
        clearLogin();
        window.location.replace("login.html");
    }

    // Viser en dato og tid i dansk format og dansk tidszone.
    function formatDateTime(value) {
        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "Tidspunkt ikke tilgængeligt";
        }

        return date.toLocaleString("da-DK", {
            timeZone: "Europe/Copenhagen",
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    // Tilføjer en navngivet oplysning til en bookings detaljer.
    function addDetail(parent, label, value) {
        const row = document.createElement("div");
        const term = document.createElement("dt");
        const description = document.createElement("dd");

        term.textContent = label;
        description.textContent = value;

        row.append(term, description);
        parent.append(row);
    }

    return { redirectToLogin, formatDateTime, addDetail };
})();