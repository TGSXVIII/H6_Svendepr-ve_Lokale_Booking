(() => {
    // Formular og tilstand for nulstilling af en glemt adgangskode.
    const form = document.getElementById("passwordResetForm");
    const identifierInput = document.getElementById("identifier");
    const message = document.getElementById("passwordResetMessage");
    const submitButton = form.querySelector('button[type="submit"]');

    let submitting = false;

    // Sender en midlertidig adgangskode via backendens nulstillingsendpoint.
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (submitting) return;

        const email = identifierInput.value.trim();
        if (!email) {
            identifierInput.setCustomValidity(
                "Indtast din e-mail.");
            identifierInput.reportValidity();
            return;
        }

        identifierInput.setCustomValidity("");
        submitting = true;
        submitButton.disabled = true;
        submitButton.textContent = "Sender...";
        identifierInput.disabled = true;
        message.textContent = "";

        let stopLoading = () => {};

        try {
            stopLoading = MercLoader.start(
                "#passwordResetLoading",
                "Sender nulstilling..."
            );

            const response = await fetch(
                `${API_BASE_URL}/users/ForgotPassword?email=${encodeURIComponent(email)}`,
                {
                    method: "PUT"
                }
            );

            if (!response.ok) {
                message.textContent =
                    `Nulstillingen kunne ikke gennemføres (HTTP ${response.status}).`;
                return;
            }

            message.textContent =
                "Hvis kontoen findes, er der sendt en midlertidig adgangskode. " +
                "Ændr den efter login på Min profil.";
        } catch (error) {
            console.error("Kunne ikke anmode om nulstilling:", error);
            message.textContent =
                error instanceof TypeError
                    ? "Kunne ikke kontakte serveren. Prøv igen."
                    : "Nulstillingen kunne ikke gennemføres. Prøv igen.";
        } finally {
            stopLoading();
            submitting = false;
            submitButton.disabled = false;
            submitButton.textContent = "Send ny adgangskode";
            identifierInput.disabled = false;
        }
    });

    identifierInput.addEventListener("input", () => {
        identifierInput.setCustomValidity("");
        message.textContent = "";
    });
})();
