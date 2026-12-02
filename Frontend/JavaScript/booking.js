// Styrer siden: rolletjek og faneskift.
(() => {
    const { redirectToLogin } = MercBooking;

    // Faner, paneler og filtre til bookingoversigten.
    const bookingViews = document.getElementById("bookingViews");
    const showMyBookings = document.getElementById("showMyBookings");
    const showApprovals = document.getElementById("showApprovals");
    const myBookingsPanel = document.getElementById("myBookingsPanel");
    const approvalsPanel = document.getElementById("approvalsPanel");
    const accessMessage = document.getElementById("bookingAccessMessage");
    const statusFilter = document.getElementById("bookingStatusFilter");

    let canReview = false;

    // Skifter mellem egne bookinger og anmodninger, hvis rollen tillader det.
    function changeView(showApprovalView) {
        if (showApprovalView && !canReview) {
            return;
        }

        myBookingsPanel.hidden = showApprovalView;
        approvalsPanel.hidden = !showApprovalView;

        showMyBookings.setAttribute("aria-pressed", String(!showApprovalView));
        showApprovals.setAttribute("aria-pressed", String(showApprovalView));
    }

    showMyBookings.addEventListener("click", () => changeView(false));

    showApprovals.addEventListener("click", () => {
        changeView(true);
        // bookingAnmodninger.js leverer listen gennem dette fælles vindueobjekt.
        MercApprovals.load();
    });

    // Henter brugerrollen og tilpasser faner og statusfiltre.
    async function init() {
        if (!hasActiveLogin()) {
            redirectToLogin();
            return;
        }

        const token = sessionStorage.getItem("mercBookingToken");

        try {
            // GET /api/users/CurrentUser: kontrollerer rolle, faner og statusfiltre.
            const response = await fetch(
                `${API_BASE_URL}/users/CurrentUser`,
                { headers: { Authorization: `Bearer ${token}` } }
            );

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            if (response.status === 401) {
                redirectToLogin();
                return;
            }

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const user = await response.json();

            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            if (!user || !["Student", "Teacher", "Admin"].includes(user.role)) {
                throw new Error("Ukendt brugerrolle.");
            }

            canReview = ["Teacher", "Admin"].includes(user.role);

            // Giver bookinganmodnings-modulet adgang til at vise og hente data.
            MercApprovals.setAccess(canReview);

            // Elever ser ingen faner.
            bookingViews.hidden = !canReview;
            showApprovals.hidden = !canReview;

            for (const value of ["pending", "rejected"]) {
                const option = statusFilter.querySelector(`option[value="${value}"]`);
                option.hidden = user.role !== "Student";
                option.disabled = user.role !== "Student";
            }
        } catch (error) {
            if (sessionStorage.getItem("mercBookingToken") !== token) {
                return;
            }

            console.error("Kunne ikke hente brugerrollen:", error);

            accessMessage.textContent =
                "Brugerrollen kunne ikke kontrolleres. Genindlæs siden for at prøve igen.";
        }
    }

    init();
})();