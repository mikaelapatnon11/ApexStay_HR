export function requireLogin(req, res, next) {
    if (!req.session?.user) {
        return res.redirect("/login");
    }

    next();
}

export function requireHRManager(req, res, next) {
    if (!req.session?.user) {
        return res.redirect("/login");
    }

    const role = String(req.session.user.role || "")
        .trim()
        .toLowerCase();

    if (role !== "admin") {
        if (req.originalUrl.startsWith("/api/")) {
            return res.status(403).json({
                success: false,
                error: "Access Denied",
                message: "You are not authorized to access this resource."
            });
        }

        return res.status(403).render("403", {
            title: "Access Denied",
            pageKey: "403",
            user: req.session.user
        });
    }

    next();
}
