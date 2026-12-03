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
    const statusFilterContainer =
        document.getElementById("bookingStatusFilterContainer");
    const pageTitle = document.getElementById("bookingPageTitle");
    const pageDescription =
        document.getElementById("bookingPageDescription");

    let canReview = false;
    let isStudent = false;

    // Skifter mellem egne bookinger og anmodninger.
    function changeView(showApprovalView) {
        if (isStudent) {
            myBookingsPanel.hidden = false;
            approvalsPanel.hidden = true;

            if (showApprovalView) {
                window.MercMyBookings?.showRequests();
                statusFilterContainer.hidden = false;
                statusFilter.disabled = false;
                statusFilter.value = "all";
                pageTitle.textContent = "Mine bookinganmodninger";
                pageDescription.textContent =
                    "Se dine afventende, godkendte, annullerede og afviste bookinganmodninger.";
            } else {
                window.MercMyBookings?.showApproved();
                statusFilterContainer.hidden = true;
                statusFilter.disabled = true;
                pageTitle.textContent = "Mine bookinger";
                pageDescription.textContent =
                    "Se dine godkendte reservationer.";
            }
        } else {
            myBookingsPanel.hidden = showApprovalView;
            approvalsPanel.hidden = !showApprovalView;
            statusFilterContainer.hidden = showApprovalView;
            statusFilter.disabled = showApprovalView;
            pageTitle.textContent = showApprovalView
                ? "Bookinganmodninger"
                : "Mine bookinger";
            pageDescription.textContent = showApprovalView
                ? "Behandl elevernes bookinganmodninger."
                : "Se dine reservationer og deres status.";

            if (showApprovalView) {
                MercApprovals.load();
            }
        }

        showMyBookings.setAttribute("aria-pressed", String(!showApprovalView));
        showApprovals.setAttribute("aria-pressed", String(showApprovalView));
    }

    showMyBookings.addEventListener("click", () => changeView(false));

    showApprovals.addEventListener("click", () => {
        changeView(true);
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
            isStudent = user.role === "Student";

            // Giver bookinganmodnings-modulet adgang til at vise og hente data.
            MercApprovals.setAccess(canReview);

            // Elever får to egne faner; lærer/admin får egne bookinger og behandling af alle anmodninger.
            bookingViews.hidden = false;
            showApprovals.hidden = false;

            if (isStudent) {
                statusFilter.value = "all";
                window.MercMyBookings?.showApproved();
                statusFilterContainer.hidden = true;
                statusFilter.disabled = true;
                pageTitle.textContent = "Mine bookinger";
                pageDescription.textContent =
                    "Se dine godkendte reservationer.";
            } else {
                window.MercMyBookings?.showAll();
            }
            showApprovals.textContent = isStudent
                ? "Mine bookinganmodninger"
                : "Bookinganmodninger";
            showApprovals.setAttribute(
                "aria-controls",
                isStudent ? "myBookingsPanel" : "approvalsPanel"
            );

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