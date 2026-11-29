import supabase from "./supabase.js";

// ==========================================
// GLOBAL VARIABLES
// ==========================================

let cameraStream = null;
let capturedImage = null;
let previewObjectURL = null;
let donorLocation = null;


// ==========================================
// LOGIN VERIFICATION
// ==========================================

async function getCurrentUser() {
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
        alert("Please log in through the main website first.");
        return null;
    }

    return data.user;
}


// ==========================================
// COMMON FUNCTIONS
// ==========================================

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function formatDate(value) {
    if (!value) return "Not available";

    const date = new Date(value);

    if (isNaN(date.getTime())) return "Not available";

    return date.toLocaleString();
}

function getContainer() {
    return document.querySelector(".container");
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
}

function clearImagePreview() {
    if (previewObjectURL) {
        URL.revokeObjectURL(previewObjectURL);
        previewObjectURL = null;
    }

    const preview = document.getElementById("imagePreview");

    if (preview) preview.innerHTML = "";
}

function showImagePreview(file) {
    const preview = document.getElementById("imagePreview");

    if (!preview || !file) return;

    clearImagePreview();

    previewObjectURL = URL.createObjectURL(file);

    const image = document.createElement("img");

    image.src = previewObjectURL;
    image.alt = "Food Image Preview";

    preview.appendChild(image);
}


// ==========================================
// NAVIGATION
// ==========================================

function goBack() {
    stopCamera();
    clearImagePreview();

    window.location.href = "food-management.html";
}

function showDashboard() {
    stopCamera();
    clearImagePreview();

    capturedImage = null;
    donorLocation = null;

    window.location.reload();
}


// ==========================================
// SEARCH AND SELECT DONOR LOCATION
// ==========================================

async function searchDonorLocation() {

    const searchInput = document.getElementById("locationSearch");
    const resultsDiv = document.getElementById("locationResults");
    const status = document.getElementById("locationStatus");
    const selectedLocationDiv =
        document.getElementById("selectedLocation");

    const searchButton =
        document.getElementById("searchLocationBtn");

    if (!searchInput || !resultsDiv || !status ||
        !selectedLocationDiv || !searchButton) {
        return;
    }

    const searchText = searchInput.value.trim();

    if (!searchText) {
        alert("Please enter a location.");
        return;
    }

    donorLocation = null;

    resultsDiv.innerHTML = "";
    selectedLocationDiv.innerHTML = "";

    status.textContent = "Searching for location...";
    status.style.color = "#718078";

    searchButton.disabled = true;

    try {

        let locations = [];

        // OPENSTREETMAP SEARCH

        try {

            const nominatimURL =
                "https://nominatim.openstreetmap.org/search?" +
                new URLSearchParams({
                    format: "jsonv2",
                    q: searchText,
                    limit: "5",
                    addressdetails: "1",
                    countrycodes: "in"
                });

            const response = await fetch(nominatimURL);

            if (response.ok) {
                locations = await response.json();
            }

        } catch (error) {
            console.warn("Nominatim search failed:", error);
        }


        // PHOTON BACKUP SEARCH

        if (!locations || locations.length === 0) {

            status.textContent =
                "Trying another location search service...";

            const photonURL =
                "https://photon.komoot.io/api/?" +
                new URLSearchParams({
                    q: searchText,
                    limit: "5",
                    lang: "en"
                });

            const response = await fetch(photonURL);

            if (!response.ok) {
                throw new Error("Location search service unavailable.");
            }

            const photonData = await response.json();

            locations = (photonData.features || []).map(feature => {

                const properties = feature.properties || {};
                const coordinates = feature.geometry.coordinates;

                const addressParts = [
                    properties.name,
                    properties.street,
                    properties.suburb,
                    properties.city,
                    properties.district,
                    properties.state,
                    properties.country,
                    properties.postcode
                ].filter(Boolean);

                return {
                    lat: coordinates[1],
                    lon: coordinates[0],
                    display_name: [...new Set(addressParts)].join(", ")
                };
            });
        }


        if (!locations || locations.length === 0) {

            status.textContent =
                "No location found. Please try another search.";

            status.style.color = "red";

            return;
        }


        status.textContent = "Select your correct location:";
        status.style.color = "green";


        locations.forEach(place => {

            const button = document.createElement("button");

            button.type = "button";
            button.className = "location-result";
            button.textContent = place.display_name;

            button.addEventListener("click", () => {

                const latitude = Number(place.lat);
                const longitude = Number(place.lon);

                if (!Number.isFinite(latitude) ||
                    !Number.isFinite(longitude)) {

                    alert("Invalid location coordinates.");
                    return;
                }

                donorLocation = {
                    latitude,
                    longitude,
                    address: place.display_name
                };

                status.textContent =
                    "Location selected successfully!";

                status.style.color = "green";

                resultsDiv.innerHTML = "";

                selectedLocationDiv.innerHTML = `
                    <strong>Selected Location:</strong>

                    <p>${escapeHTML(place.display_name)}</p>

                    <p>
                        Latitude: ${latitude}<br>
                        Longitude: ${longitude}
                    </p>

                    <a
                        href="https://www.google.com/maps?q=${latitude},${longitude}"
                        target="_blank"
                        rel="noopener noreferrer"
                    >
                        View on Google Maps
                    </a>
                `;
            });

            resultsDiv.appendChild(button);
        });

    } catch (error) {

        console.error("Location Search Error:", error);

        status.textContent =
            "Unable to search location. Please try again.";

        status.style.color = "red";

    } finally {

        searchButton.disabled = false;
    }
}


// ==========================================
// DONATE FOOD
// ==========================================

async function donateFood() {

    const user = await getCurrentUser();

    if (!user) return;

    stopCamera();
    clearImagePreview();

    capturedImage = null;
    donorLocation = null;

    const container = getContainer();

    if (!container) return;

    container.innerHTML = `

        <h1>🍱 Donate Food</h1>

        <p class="subtitle">
            Share your surplus food with people in need.
        </p>

        <form id="donationForm" class="donation-form">

            <label for="donorName">Donor Name</label>

            <input
                type="text"
                id="donorName"
                placeholder="Enter your name"
                required
            >

            <label for="donorPhone">Phone Number</label>

            <input
                type="tel"
                id="donorPhone"
                placeholder="Enter 10-digit phone number"
                maxlength="10"
                pattern="[0-9]{10}"
                required
            >

            <label for="foodName">Food Name</label>

            <input
                type="text"
                id="foodName"
                placeholder="Enter food name"
                required
            >

            <label for="category">Food Category</label>

            <select id="category" required>
                <option value="">Select Category</option>
                <option value="Cooked Food">Cooked Food</option>
                <option value="Raw Food">Raw Food</option>
                <option value="Fruits">Fruits</option>
                <option value="Vegetables">Vegetables</option>
                <option value="Bakery Items">Bakery Items</option>
                <option value="Other">Other</option>
            </select>

            <label for="foodType">Food Type</label>

            <select id="foodType" required>
                <option value="">Select Food Type</option>
                <option value="Veg">🟢 Vegetarian (Veg)</option>
                <option value="Non-Veg">🔴 Non-Vegetarian (Non-Veg)</option>
            </select>

            <label for="quantity">Quantity</label>

            <input
                type="number"
                id="quantity"
                min="0.1"
                step="0.1"
                placeholder="Enter quantity"
                required
            >

            <label for="unit">Unit</label>

            <select id="unit" required>
                <option value="">Select Unit</option>
                <option value="Kg">Kg</option>
                <option value="Grams">Grams</option>
                <option value="Litres">Litres</option>
                <option value="Packets">Packets</option>
                <option value="Plates">Plates</option>
                <option value="Boxes">Boxes</option>
            </select>

            <label for="preparedAt">
                Prepared Date and Time
            </label>

            <input
                type="datetime-local"
                id="preparedAt"
                required
            >

            <label for="expiryAt">
                Expiry Date and Time
            </label>

            <input
                type="datetime-local"
                id="expiryAt"
                required
            >

            <label for="description">Description</label>

            <textarea
                id="description"
                rows="4"
                placeholder="Enter food details"
            ></textarea>

            <h3>📍 Select Donor Location</h3>

            <p>Search and select your pickup location.</p>

            <input
                type="text"
                id="locationSearch"
                placeholder="Search area, city, shop or address"
                required
            >

            <button
                type="button"
                id="searchLocationBtn"
                class="submit-btn"
            >
                🔍 Search Location
            </button>

            <p id="locationStatus">No location selected.</p>

            <div id="locationResults"></div>

            <div id="selectedLocation"></div>

            <label for="foodImage">Upload Food Image</label>

            <input
                type="file"
                id="foodImage"
                accept="image/*"
            >

            <p>OR capture an image using your camera.</p>

            <button
                type="button"
                id="openCameraBtn"
                class="submit-btn"
            >
                📷 Open Camera
            </button>

            <video
                id="camera"
                autoplay
                playsinline
                style="display:none;"
            ></video>

            <button
                type="button"
                id="captureBtn"
                class="submit-btn"
                style="display:none;"
            >
                Capture Image
            </button>

            <div id="imagePreview"></div>

            <button
                type="submit"
                id="submitBtn"
                class="submit-btn"
            >
                Submit Donation
            </button>

            <button
                type="button"
                class="cancel-btn"
                onclick="showDashboard()"
            >
                Cancel
            </button>

        </form>
    `;


    // FORM ELEMENTS

    const form = document.getElementById("donationForm");

    const imageInput = document.getElementById("foodImage");

    const video = document.getElementById("camera");

    const openCameraBtn =
        document.getElementById("openCameraBtn");

    const captureBtn =
        document.getElementById("captureBtn");

    const submitBtn =
        document.getElementById("submitBtn");

    const locationSearch =
        document.getElementById("locationSearch");


    // LOCATION SEARCH

    document.getElementById("searchLocationBtn")
        .addEventListener("click", searchDonorLocation);


    locationSearch.addEventListener("input", () => {

        donorLocation = null;

        document.getElementById("selectedLocation").innerHTML = "";

        document.getElementById("locationResults").innerHTML = "";

        document.getElementById("locationStatus").textContent =
            "Please search and select your location.";

        document.getElementById("locationStatus").style.color =
            "#718078";
    });


    // IMAGE UPLOAD

    imageInput.addEventListener("change", () => {

        capturedImage = null;

        const file = imageInput.files[0];

        if (!file) {
            clearImagePreview();
            return;
        }

        if (!file.type.startsWith("image/")) {

            alert("Please select a valid image.");

            imageInput.value = "";

            clearImagePreview();

            return;
        }

        if (file.size > 5 * 1024 * 1024) {

            alert("Image size must be less than 5 MB.");

            imageInput.value = "";

            clearImagePreview();

            return;
        }

        showImagePreview(file);
    });


    // OPEN CAMERA

    openCameraBtn.addEventListener("click", async () => {

        try {

            stopCamera();

            if (!navigator.mediaDevices ||
                !navigator.mediaDevices.getUserMedia) {

                throw new Error("Camera is not supported.");
            }

            cameraStream =
                await navigator.mediaDevices.getUserMedia({
                    video: {
                        facingMode: "environment"
                    },
                    audio: false
                });

            video.srcObject = cameraStream;

            video.style.display = "block";

            captureBtn.style.display = "block";

        } catch (error) {

            console.error("Camera Error:", error);

            alert(
                "Unable to open camera. Please allow camera permission and use localhost or HTTPS."
            );
        }
    });


    // CAPTURE IMAGE

    captureBtn.addEventListener("click", () => {

        if (!video.videoWidth || !video.videoHeight) {

            alert("Camera is not ready. Please try again.");

            return;
        }

        const canvas = document.createElement("canvas");

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        const context = canvas.getContext("2d");

        context.drawImage(video, 0, 0);

        canvas.toBlob(blob => {

            if (!blob) {

                alert("Unable to capture image.");

                return;
            }

            capturedImage = new File(
                [blob],
                "food-" + Date.now() + ".jpg",
                { type: "image/jpeg" }
            );

            imageInput.value = "";

            showImagePreview(capturedImage);

            stopCamera();

            video.srcObject = null;

            video.style.display = "none";

            captureBtn.style.display = "none";

            alert("Image captured successfully!");

        }, "image/jpeg", 0.9);
    });


    // ======================================
    // SUBMIT DONATION
    // ======================================

    form.addEventListener("submit", async event => {

        event.preventDefault();

        if (submitBtn.disabled) return;


        // FORM VALUES

        const donorName =
            document.getElementById("donorName").value.trim();

        const donorPhone =
            document.getElementById("donorPhone").value.trim();

        const foodName =
            document.getElementById("foodName").value.trim();

        const category =
            document.getElementById("category").value;

        const foodType =
            document.getElementById("foodType").value;

        const quantity =
            Number(document.getElementById("quantity").value);

        const unit =
            document.getElementById("unit").value;

        const preparedAt =
            document.getElementById("preparedAt").value;

        const expiryAt =
            document.getElementById("expiryAt").value;

        const description =
            document.getElementById("description").value.trim();

        const selectedImage =
            capturedImage || imageInput.files[0] || null;


        // VALIDATION

        if (!donorName || !donorPhone ||
            !foodName || !category || !foodType || !unit) {

            alert("Please fill in all required details.");

            return;
        }

        if (!/^[0-9]{10}$/.test(donorPhone)) {

            alert("Please enter a valid 10-digit phone number.");

            return;
        }

        if (!Number.isFinite(quantity) || quantity <= 0) {

            alert("Please enter a valid quantity.");

            return;
        }

        if (!preparedAt || !expiryAt) {

            alert("Please enter preparation and expiry dates.");

            return;
        }

        const preparedDate = new Date(preparedAt);

        const expiryDate = new Date(expiryAt);

        if (isNaN(preparedDate.getTime()) ||
            isNaN(expiryDate.getTime())) {

            alert("Please enter valid dates.");

            return;
        }

        if (expiryDate <= preparedDate) {

            alert("Expiry date must be after preparation date.");

            return;
        }

        if (expiryDate <= new Date()) {

            alert("Food expiry date and time must be in the future.");

            return;
        }

        if (!donorLocation) {

            alert("Please search and select your donor location.");

            return;
        }

        if (selectedImage &&
            !selectedImage.type.startsWith("image/")) {

            alert("Please select a valid image.");

            return;
        }

        if (selectedImage &&
            selectedImage.size > 5 * 1024 * 1024) {

            alert("Image size must be less than 5 MB.");

            return;
        }


        submitBtn.disabled = true;

        submitBtn.textContent = "Submitting...";

        let uploadedFilePath = null;


        try {

            // VERIFY LOGIN AGAIN

            const currentUser = await getCurrentUser();

            if (!currentUser) {

                throw new Error(
                    "Your login session has expired."
                );
            }


            // UPLOAD IMAGE

            let imageURL = null;

            if (selectedImage) {

                const fileExtension =
                    selectedImage.name.split(".").pop().toLowerCase();

                const safeExtension =
                    /^[a-z0-9]+$/.test(fileExtension)
                        ? fileExtension
                        : "jpg";

                const fileName =
                    currentUser.id + "/" +
                    Date.now() + "-" +
                    Math.random().toString(36).slice(2) +
                    "." + safeExtension;

                const { error: uploadError } = await supabase
                    .storage
                    .from("food-images")
                    .upload(fileName, selectedImage, {
                        cacheControl: "3600",
                        upsert: false,
                        contentType: selectedImage.type || "image/jpeg"
                    });

                if (uploadError) throw uploadError;

                uploadedFilePath = fileName;

                const { data: publicURLData } = supabase
                    .storage
                    .from("food-images")
                    .getPublicUrl(fileName);

                imageURL = publicURLData.publicUrl;
            }


            // DONATION DETAILS

            const donationDetails = {

                donor_id: currentUser.id,

                donor_name: donorName,

                donor_phone: donorPhone,

                food_name: foodName,

                category: category,

                food_type: foodType,

                quantity: quantity,

                unit: unit,

                prepared_at: preparedDate.toISOString(),

                expiry_at: expiryDate.toISOString(),

                description: description,

                image_url: imageURL,

                status: "Available",

                donor_latitude: donorLocation.latitude,

                donor_longitude: donorLocation.longitude
            };


            // INSERT INTO SUPABASE

            const { error: insertError } = await supabase
                .from("donations")
                .insert([donationDetails]);

            if (insertError) throw insertError;


            // SUCCESS

            stopCamera();

            clearImagePreview();

            capturedImage = null;

            donorLocation = null;

            alert("🎉 Food donation submitted successfully!");

            showDashboard();


        } catch (error) {

            console.error("Donation Error:", error);


            // REMOVE IMAGE IF INSERT FAILED

            if (uploadedFilePath) {

                const { error: removeError } = await supabase
                    .storage
                    .from("food-images")
                    .remove([uploadedFilePath]);

                if (removeError) {
                    console.error("Image cleanup failed:", removeError);
                }
            }

            alert(
                "Unable to submit donation: " +
                (error.message || "Please try again.")
            );

        } finally {

            submitBtn.disabled = false;

            submitBtn.textContent = "Submit Donation";
        }
    });
}


// ==========================================
// MY DONATIONS
// ==========================================

async function myDonations() {

    const user = await getCurrentUser();

    if (!user) return;

    stopCamera();

    clearImagePreview();

    const container = getContainer();

    if (!container) return;

    container.innerHTML = `

        <h1>🍱 My Donations</h1>

        <p class="subtitle">
            View the food donations you have submitted.
        </p>

        <div id="donationList">
            <p class="empty-message">Loading donations...</p>
        </div>

        <button
            type="button"
            class="cancel-btn"
            onclick="showDashboard()"
        >
            Back to Dashboard
        </button>
    `;

    const donationList =
        document.getElementById("donationList");


    try {

        // FETCH ONLY LOGGED-IN DONOR'S DONATIONS

        const { data: donations, error } = await supabase
            .from("donations")
            .select("*")
            .eq("donor_id", user.id)
            .order("created_at", {
                ascending: false
            });

        if (error) throw error;


        if (!donations || donations.length === 0) {

            donationList.innerHTML = `
                <p class="empty-message">
                    You have not donated any food yet.
                </p>
            `;

            return;
        }


        donationList.innerHTML = donations.map(food => {

            const imageHTML = food.image_url
                ? `
                    <img
                        src="${escapeHTML(food.image_url)}"
                        alt="${escapeHTML(food.food_name)}"
                        class="donation-image"
                        loading="lazy"
                    >
                `
                : `<p>No image available</p>`;


            const hasLocation =
                food.donor_latitude !== null &&
                food.donor_latitude !== undefined &&
                food.donor_longitude !== null &&
                food.donor_longitude !== undefined;

            const locationHTML = hasLocation
                ? `
                    <p>
                        <strong>📍 Donor Location:</strong>

                        <a
                            href="https://www.google.com/maps?q=${Number(food.donor_latitude)},${Number(food.donor_longitude)}"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            View on Google Maps
                        </a>
                    </p>
                `
                : `<p>📍 Location not available</p>`;


            const foodTypeHTML =
                food.food_type === "Non-Veg"
                    ? "🔴 Non-Vegetarian"
                    : food.food_type === "Veg"
                        ? "🟢 Vegetarian"
                        : "Not specified";


            return `

                <div class="donation-card">

                    <div class="donation-image-container">
                        ${imageHTML}
                    </div>

                    <div class="donation-details">

                        <h2>${escapeHTML(food.food_name)}</h2>

                        <p>
                            <strong>Donor Name:</strong>
                            ${escapeHTML(food.donor_name || "Not available")}
                        </p>

                        <p>
                            <strong>Category:</strong>
                            ${escapeHTML(food.category)}
                        </p>

                        <p>
                            <strong>Food Type:</strong>
                            ${foodTypeHTML}
                        </p>

                        <p>
                            <strong>Quantity:</strong>
                            ${escapeHTML(food.quantity)}
                            ${escapeHTML(food.unit)}
                        </p>

                        <p>
                            <strong>Prepared At:</strong>
                            ${escapeHTML(formatDate(food.prepared_at))}
                        </p>

                        <p>
                            <strong>Expiry At:</strong>
                            ${escapeHTML(formatDate(food.expiry_at))}
                        </p>

                        <p>
                            <strong>Description:</strong>
                            ${escapeHTML(food.description || "No description")}
                        </p>

                        ${locationHTML}

                        <p>
                            <strong>Status:</strong>

                            <span class="donation-status">
                                ${escapeHTML(food.status || "Available")}
                            </span>
                        </p>

                    </div>

                </div>

            `;

        }).join("");


    } catch (error) {

        console.error("My Donations Error:", error);

        donationList.innerHTML = `
            <p class="error-message">
                Unable to load donations.
                ${escapeHTML(error.message || "Please try again.")}
            </p>
        `;
    }
}


// ==========================================
// COMMON FEATURE PAGE
// ==========================================

function showFeaturePage(title, subtitle, listId, message) {

    stopCamera();

    clearImagePreview();

    const container = getContainer();

    if (!container) return;

    container.innerHTML = `

        <h1>${title}</h1>

        <p class="subtitle">${subtitle}</p>

        <div id="${listId}">
            <p class="empty-message">${message}</p>
        </div>

        <button
            type="button"
            class="cancel-btn"
            onclick="showDashboard()"
        >
            Back to Dashboard
        </button>
    `;
}


// ==========================================
// FOOD REQUESTS
// ==========================================

async function foodRequests() {

    const user = await getCurrentUser();

    if (!user) return;

    showFeaturePage(
        "📩 Food Requests",
        "View requests received for your donated food.",
        "foodRequestsList",
        "No food requests have been placed yet."
    );
}


// ==========================================
// ACCEPTED REQUESTS
// ==========================================

async function acceptedRequests() {

    const user = await getCurrentUser();

    if (!user) return;

    showFeaturePage(
        "🛵 Accepted Requests - Awaiting Pickup",
        "These foods have been accepted but have not yet been collected.",
        "acceptedRequestsList",
        "No accepted requests to display yet. Accepted requests will remain here until the receiver collects the food."
    );
}


// ==========================================
// RECEIVED FOOD AND FEEDBACK
// ==========================================

async function receivedFoodFeedback() {

    const user = await getCurrentUser();

    if (!user) return;

    showFeaturePage(
        "⭐ Received Food & Feedback",
        "Food collected by receivers today and their feedback.",
        "receivedFoodList",
        "No food has been collected today yet. Collected food and receiver feedback will appear here."
    );
}


// ==========================================
// PAGE CLEANUP
// ==========================================

window.addEventListener("beforeunload", () => {

    stopCamera();

    clearImagePreview();
});


// ==========================================
// EXPORT FUNCTIONS
// ==========================================

window.goBack = goBack;

window.donateFood = donateFood;

window.myDonations = myDonations;

window.foodRequests = foodRequests;

window.acceptedRequests = acceptedRequests;

window.receivedFoodFeedback = receivedFoodFeedback;

window.showDashboard = showDashboard;