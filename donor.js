import supabase from "./supabase.js";

// ==========================================
// GLOBAL VARIABLES
// ==========================================

let cameraStream = null;
let capturedImage = null;
let previewObjectURL = null;
let donorLocation = null;


// ==========================================
// DONOR IDENTIFICATION - SUPABASE LOGIN
// ==========================================

async function getCurrentUser() {

    const { data, error } = await supabase.auth.getUser();

    if (error || !data?.user) {

        window.location.replace("index.html");

        throw new Error("Please login first.");

    }

    return data.user;
}


// ==========================================
// VERIFY LOGIN WHEN DONOR PAGE OPENS
// ==========================================

async function verifyDonorLogin() {

    try {

        await getCurrentUser();

    } catch (error) {

        console.error("Donor login verification:", error);

    }

}

verifyDonorLogin();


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

    if (isNaN(date.getTime())) {
        return "Not available";
    }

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

    if (preview) {
        preview.innerHTML = "";
    }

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


    if (
        !searchInput ||
        !resultsDiv ||
        !status ||
        !selectedLocationDiv ||
        !searchButton
    ) {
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


        // OpenStreetMap Nominatim search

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


        // Alternative Photon location search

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


                if (
                    !Number.isFinite(latitude) ||
                    !Number.isFinite(longitude)
                ) {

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
                        rel="noopener noreferrer">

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
// CAMERA FUNCTIONS
// ==========================================

async function startCamera() {

    const video = document.getElementById("cameraPreview");

    if (!video) return;


    try {

        stopCamera();


        cameraStream = await navigator.mediaDevices.getUserMedia({

            video: { facingMode: "environment" },

            audio: false

        });


        video.srcObject = cameraStream;

        video.style.display = "block";

        await video.play();


    } catch (error) {

        alert("Unable to open camera. Please allow camera permission.");

        console.error(error);

    }

}


function capturePhoto() {

    const video = document.getElementById("cameraPreview");


    if (!video || !cameraStream) {

        alert("Please start the camera first.");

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

            `food-${Date.now()}.jpg`,

            { type: "image/jpeg" }

        );


        showImagePreview(capturedImage);

        stopCamera();

        video.style.display = "none";


    }, "image/jpeg", 0.90);

}


// ==========================================
// IMAGE UPLOAD
// ==========================================

function handleImageUpload(event) {

    const file = event.target.files?.[0];

    if (!file) return;


    if (!file.type.startsWith("image/")) {

        alert("Please select a valid image.");

        event.target.value = "";

        return;

    }


    capturedImage = file;

    showImagePreview(file);

}


// ==========================================
// UPLOAD IMAGE TO SUPABASE STORAGE
// ==========================================

async function uploadFoodImage() {

    if (!capturedImage) return null;


    const fileExtension =
        capturedImage.name.split(".").pop() || "jpg";


    const fileName =
        `${Date.now()}-${crypto.randomUUID()}.${fileExtension}`;


    const filePath = `donations/${fileName}`;


    const { error } = await supabase.storage

        .from("food-images")

        .upload(filePath, capturedImage, {

            cacheControl: "3600",

            upsert: false,

            contentType: capturedImage.type

        });


    if (error) {

        throw new Error(`Image upload failed: ${error.message}`);

    }


    const { data } = supabase.storage

        .from("food-images")

        .getPublicUrl(filePath);


    return data.publicUrl;

}


// ==========================================
// DONATE FOOD FORM - SINGLE PAGE
// ==========================================

async function donateFood() {

    try {

        await getCurrentUser();

    } catch (error) {

        return;

    }


    stopCamera();

    clearImagePreview();

    capturedImage = null;

    donorLocation = null;


    const main = getContainer();

    if (!main) return;


    main.innerHTML = `

        <h1>🌱 Donate Food</h1>

        <p class="subtitle">
            Share your food with someone who needs it.
        </p>

        <div class="feature-content">

            <button
                type="button"
                class="back-btn"
                onclick="showDashboard()">

                ← Dashboard

            </button>


            <form
                id="donationForm"
                class="donation-form"
                novalidate>


                <h3>Donor Details</h3>

                <label>
                    Donor Name

                    <input
                        type="text"
                        name="donor_name"
                        placeholder="Enter your name"
                        required>
                </label>


                <label>
                    Donor Phone Number

                    <input
                        type="tel"
                        name="donor_phone"
                        placeholder="Enter 10-digit phone number"
                        maxlength="10"
                        required>
                </label>


                <h3>Food Details</h3>

                <label>
                    Food Name

                    <input
                        type="text"
                        name="food_name"
                        placeholder="Example: Rice and Dal"
                        required>
                </label>


                <label>
                    Food Category

                    <select name="category" required>

                        <option value="">Select Category</option>

                        <option value="Cooked Food">Cooked Food</option>

                        <option value="Raw Food">Raw Food</option>

                        <option value="Fruits">Fruits</option>

                        <option value="Vegetables">Vegetables</option>

                        <option value="Bakery">Bakery</option>

                        <option value="Other">Other</option>

                    </select>
                </label>


                <label>
                    Food Type

                    <select name="food_type" required>

                        <option value="">Select Food Type</option>

                        <option value="Veg">Veg</option>

                        <option value="Non-Veg">Non-Veg</option>

                    </select>
                </label>


                <label>
                    Quantity

                    <input
                        type="number"
                        name="quantity"
                        min="0.01"
                        step="0.01"
                        placeholder="Enter quantity"
                        required>
                </label>


                <label>
                    Unit

                    <select name="unit" required>

                        <option value="">Select Unit</option>

                        <option value="kg">Kilograms</option>

                        <option value="grams">Grams</option>

                        <option value="litres">Litres</option>

                        <option value="ml">Millilitres</option>

                        <option value="plates">Plates</option>

                        <option value="packets">Packets</option>

                        <option value="pieces">Pieces</option>

                    </select>
                </label>


                <h3>Food Preparation Details</h3>

                <label>
                    Prepared Date and Time

                    <input
                        type="datetime-local"
                        name="prepared_at"
                        required>
                </label>


                <label>
                    Expiry Date and Time

                    <input
                        type="datetime-local"
                        name="expiry_at"
                        required>
                </label>


                <label>
                    Food Description

                    <textarea
                        name="description"
                        rows="4"
                        placeholder="Enter food details"
                        required></textarea>
                </label>


                <h3>Food Image</h3>

                <p>
                    Upload a food image or capture one using your camera.
                </p>


                <label>
                    Upload Food Image

                    <input
                        type="file"
                        id="foodImage"
                        accept="image/*">
                </label>


                <button
                    type="button"
                    id="startCameraBtn">

                    📷 Open Camera

                </button>


                <video
                    id="cameraPreview"
                    autoplay
                    playsinline
                    style="display:none; width:100%; max-width:350px;">

                </video>


                <button
                    type="button"
                    id="capturePhotoBtn">

                    Capture Photo

                </button>


                <div id="imagePreview"></div>


                <p>
                    You can continue without an image if you do not have one.
                </p>


                <h3>Donor Location</h3>

                <p>
                    Search and select the location from where
                    the food can be collected.
                </p>


                <label>
                    Search Your Location

                    <input
                        type="text"
                        id="locationSearch"
                        placeholder="Enter your address, area or city">
                </label>


                <button
                    type="button"
                    id="searchLocationBtn">

                    Search Location

                </button>


                <p id="locationStatus"></p>

                <div id="locationResults"></div>

                <div id="selectedLocation"></div>


                <p id="donationMessage" hidden></p>


                <button
                    type="submit"
                    id="submitDonationBtn"
                    class="submit-btn">

                    Submit Donation

                </button>


                <button
                    type="button"
                    class="cancel-btn"
                    onclick="showDashboard()">

                    Cancel

                </button>


            </form>

        </div>

    `;


    // FORM EVENT CONNECTIONS

    const form = document.getElementById("donationForm");


    document.getElementById("foodImage")

        .addEventListener("change", handleImageUpload);


    document.getElementById("startCameraBtn")

        .addEventListener("click", startCamera);


    document.getElementById("capturePhotoBtn")

        .addEventListener("click", capturePhoto);


    document.getElementById("searchLocationBtn")

        .addEventListener("click", searchDonorLocation);


    form.addEventListener("submit", submitDonation);

}


// ==========================================
// SUBMIT DONATION TO SUPABASE
// ==========================================

async function submitDonation(event) {

    event.preventDefault();


    const form = event.currentTarget;

    const formData = new FormData(form);


    const submitButton =
        document.getElementById("submitDonationBtn");


    if (!form.checkValidity()) {

        form.reportValidity();

        return;

    }


    // Validate donor phone number

    const phone = formData.get("donor_phone").trim();


    if (!/^[0-9+\-\s()]{7,15}$/.test(phone)) {

        showDonationMessage(
            "Please enter a valid phone number.",
            true
        );

        return;

    }


    // Validate preparation and expiry dates

    const preparedAt = new Date(formData.get("prepared_at"));

    const expiryAt = new Date(formData.get("expiry_at"));


    if (
        isNaN(preparedAt.getTime()) ||
        isNaN(expiryAt.getTime()) ||
        expiryAt <= preparedAt
    ) {

        showDonationMessage(
            "Expiry date and time must be later than preparation date and time.",
            true
        );

        return;

    }


    // Validate quantity

    const quantity = Number(formData.get("quantity"));


    if (!Number.isFinite(quantity) || quantity <= 0) {

        showDonationMessage(
            "Please enter a valid food quantity.",
            true
        );

        return;

    }


    // Validate location

    if (!donorLocation) {

        showDonationMessage(
            "Please search and select your donor location.",
            true
        );

        return;

    }


    submitButton.disabled = true;

    submitButton.textContent = "Submitting...";


    try {

        // Get actual logged-in Supabase user

        const user = await getCurrentUser();


        let imageURL = null;


        // Upload image if selected

        if (capturedImage) {

            imageURL = await uploadFoodImage();

        }


        // Donation information

        const donation = {

            food_name: formData.get("food_name").trim(),

            category: formData.get("category"),

            food_type: formData.get("food_type"),

            quantity: quantity,

            unit: formData.get("unit"),

            prepared_at: preparedAt.toISOString(),

            expiry_at: expiryAt.toISOString(),

            description: formData.get("description").trim(),

            image_url: imageURL,

            status: "Available",

            donor_id: user.id,

            donor_name: formData.get("donor_name").trim(),

            donor_phone: phone,

            donor_latitude: donorLocation.latitude,

            donor_longitude: donorLocation.longitude

        };


        // Insert donation into Supabase

        const { error } = await supabase

            .from("donations")

            .insert(donation);


        if (error) {

            throw new Error(error.message);

        }


        showDonationMessage(
            "Food donation submitted successfully!",
            false
        );


        // Reset form after successful submission

        form.reset();

        capturedImage = null;

        donorLocation = null;

        stopCamera();

        clearImagePreview();


        document.getElementById("selectedLocation").innerHTML = "";

        document.getElementById("locationResults").innerHTML = "";

        document.getElementById("locationStatus").textContent = "";


    } catch (error) {

        console.error("Donation submission error:", error);

        showDonationMessage(
            `Unable to submit donation: ${error.message}`,
            true
        );


    } finally {

        submitButton.disabled = false;

        submitButton.textContent = "Submit Donation";

    }

}


// ==========================================
// DONATION MESSAGE
// ==========================================

function showDonationMessage(text, isError) {

    const message = document.getElementById("donationMessage");

    if (!message) return;


    message.hidden = false;


    message.className = isError
        ? "message error"
        : "message success";


    message.textContent = text;

}


// ==========================================
// MY DONATIONS
// ==========================================

async function myDonations() {

    const main = getContainer();

    if (!main) return;


    main.innerHTML = `

        <h1>🍱 My Donations</h1>

        <p class="subtitle">
            View all the food you have donated.
        </p>

        <div class="feature-content">

            <button
                class="back-btn"
                onclick="showDashboard()">

                ← Dashboard

            </button>


            <div id="donationList" class="grid">

                <p class="empty">
                    Loading your donations...
                </p>

            </div>

        </div>

    `;


    const list = document.getElementById("donationList");


    try {

        const user = await getCurrentUser();


        const { data, error } = await supabase

            .from("donations")

            .select("*")

            .eq("donor_id", user.id)

            .order("created_at", { ascending: false });


        if (error) {

            throw new Error(error.message);

        }


        if (!data || data.length === 0) {

            list.innerHTML = `

                <p class="empty">
                    You have not donated any food yet.
                </p>

            `;

            return;

        }


        list.innerHTML = data.map(food => `

            <article class="panel">

                ${food.image_url
                    ? `
                        <img
                            src="${escapeHTML(food.image_url)}"
                            alt="${escapeHTML(food.food_name)}">
                    `
                    : ""
                }


                <h3>${escapeHTML(food.food_name)}</h3>


                <p>
                    <b>Category:</b>
                    ${escapeHTML(food.category)}
                </p>


                <p>
                    <b>Food Type:</b>
                    ${escapeHTML(food.food_type)}
                </p>


                <p>
                    <b>Quantity:</b>
                    ${escapeHTML(food.quantity)}
                    ${escapeHTML(food.unit)}
                </p>


                <p>
                    <b>Prepared:</b>
                    ${escapeHTML(formatDate(food.prepared_at))}
                </p>


                <p>
                    <b>Expiry:</b>
                    ${escapeHTML(formatDate(food.expiry_at))}
                </p>


                <p>
                    <b>Status:</b>
                    ${escapeHTML(food.status || "Available")}
                </p>


                <p>
                    <b>Description:</b>
                    ${escapeHTML(food.description || "Not provided")}
                </p>

            </article>

        `).join("");


    } catch (error) {

        console.error("My Donations Error:", error);


        list.innerHTML = `

            <p class="message error">
                Unable to load donations:
                ${escapeHTML(error.message)}
            </p>

        `;

    }

}


// ==========================================
// FOOD REQUESTS
// ==========================================

async function foodRequests() {

    const main = getContainer();

    if (!main) return;


    main.innerHTML = `

        <h1>📩 Food Requests</h1>

        <p class="subtitle">
            View requests received from food receivers.
        </p>

        <div class="feature-content">

            <button
                class="back-btn"
                onclick="showDashboard()">

                ← Dashboard

            </button>


            <div id="requestList" class="grid">

                <p class="empty">
                    Loading food requests...
                </p>

            </div>

        </div>

    `;


    const list = document.getElementById("requestList");


    try {

        const user = await getCurrentUser();


        const { data, error } = await supabase

            .from("food_requests")

            .select("*, donations(*)")

            .eq("donor_id", user.id)

            .eq("status", "Pending")

            .order("created_at", { ascending: false });


        if (error) {

            throw new Error(error.message);

        }


        if (!data || data.length === 0) {

            list.innerHTML = `

                <p class="empty">
                    No new food requests yet.
                </p>

            `;

            return;

        }


        list.innerHTML = data.map(request => `

            <article class="panel">

                <h3>Food Request</h3>


                ${
                    request.donations
                        ? `

                            <h4>
                                ${escapeHTML(request.donations.food_name)}
                            </h4>


                            <p>
                                <b>Food Quantity:</b>

                                ${escapeHTML(request.donations.quantity)}

                                ${escapeHTML(request.donations.unit)}
                            </p>

                        `
                        : "<p>Donation details unavailable.</p>"
                }


                <p>
                    <b>Receiver:</b>

                    ${escapeHTML(request.receiver_name || "Not provided")}
                </p>


                <p>
                    <b>Collector:</b>

                    ${escapeHTML(
                        request.collector_name ||
                        request.receiver_name ||
                        "Receiver"
                    )}
                </p>


                <p>
                    <b>Collector Address:</b>

                    ${escapeHTML(request.collector_address || "Not provided")}
                </p>


                <p>
                    <b>Collector Phone:</b>

                    ${escapeHTML(request.collector_phone || "Not provided")}
                </p>


                ${receiverLocationLink(request)}


                <p>
                    <b>Request Date:</b>

                    ${escapeHTML(formatDate(request.created_at))}
                </p>


                <p>
                    <b>Status:</b>

                    <span class="status">Pending</span>
                </p>


                <div class="request-actions">

                    <button
                        type="button"
                        onclick="updateFoodRequest('${escapeHTML(request.id)}', 'Accepted')">

                        Accept

                    </button>


                    <button
                        type="button"
                        onclick="updateFoodRequest('${escapeHTML(request.id)}', 'Rejected')">

                        Reject

                    </button>

                </div>

            </article>

        `).join("");


    } catch (error) {

        console.error("Food Requests Error:", error);


        list.innerHTML = `

            <p class="message error">
                Unable to load requests:
                ${escapeHTML(error.message)}
            </p>

        `;

    }

}


// ==========================================
// RECEIVER GPS LOCATION LINK
// ==========================================

function receiverLocationLink(request) {

    const lat = Number(request.receiver_latitude);

    const lon = Number(request.receiver_longitude);


    if (
        request.receiver_latitude == null ||
        request.receiver_longitude == null ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lon)
    ) {

        return `

            <p>
                <b>Receiver GPS:</b>
                Location not available
            </p>

        `;

    }


    return `

        <p>
            <b>Receiver GPS Location:</b>
        </p>


        <a
            class="maplink"
            href="https://www.google.com/maps?q=${lat},${lon}"
            target="_blank"
            rel="noopener noreferrer">

            📍 View Receiver Location on Google Maps

        </a>

    `;

}


// ==========================================
// ACCEPT OR REJECT FOOD REQUEST
// ==========================================

async function updateFoodRequest(requestId, newStatus) {

    if (!["Accepted", "Rejected"].includes(newStatus)) {
        return;
    }


    try {

        const user = await getCurrentUser();


        // Find request and donation

        const { data: request, error: requestError } = await supabase

            .from("food_requests")

            .select("id, donation_id, donor_id, status")

            .eq("id", requestId)

            .eq("donor_id", user.id)

            .single();


        if (requestError || !request) {

            throw new Error(
                requestError?.message ||
                "Request could not be found."
            );

        }


        if (request.status !== "Pending") {

            throw new Error(
                "This request has already been processed."
            );

        }


        // Update request status

        const { data: updatedRequest, error: updateError } =
            await supabase

                .from("food_requests")

                .update({ status: newStatus })

                .eq("id", requestId)

                .eq("donor_id", user.id)

                .eq("status", "Pending")

                .select("id");


        if (updateError) {

            throw new Error(updateError.message);

        }


        if (!updatedRequest || updatedRequest.length === 0) {

            throw new Error(
                "Request was not updated. Please check Supabase permissions."
            );

        }


        // Reserve food if accepted

        if (newStatus === "Accepted") {

            const { data: updatedDonation, error: donationError } =
                await supabase

                    .from("donations")

                    .update({ status: "Reserved" })

                    .eq("id", request.donation_id)

                    .eq("donor_id", user.id)

                    .eq("status", "Available")

                    .select("id");


            if (donationError) {

                throw new Error(
                    `Request was accepted, but food could not be reserved: ${donationError.message}`
                );

            }


            if (!updatedDonation || updatedDonation.length === 0) {

                throw new Error(
                    "Request was accepted, but donation status was not changed. Check donation permissions."
                );

            }

        }


        alert(
            newStatus === "Accepted"
                ? "Food request accepted. Food is now reserved."
                : "Food request rejected."
        );


        await foodRequests();


    } catch (error) {

        console.error("Request update error:", error);

        alert(`Unable to update request: ${error.message}`);

    }

}


// ==========================================
// ACCEPTED REQUESTS - AWAITING PICKUP
// ==========================================

async function acceptedRequests() {

    const main = getContainer();

    if (!main) return;


    main.innerHTML = `

        <h1>🛵 Accepted Requests</h1>

        <p class="subtitle">
            Food requests you have accepted and are waiting for pickup.
        </p>


        <div class="feature-content">

            <button
                class="back-btn"
                onclick="showDashboard()">

                ← Dashboard

            </button>


            <div id="acceptedList" class="grid">

                <p class="empty">
                    Loading accepted requests...
                </p>

            </div>

        </div>

    `;


    const list = document.getElementById("acceptedList");


    try {

        const user = await getCurrentUser();


        const { data, error } = await supabase

            .from("food_requests")

            .select("*, donations(*)")

            .eq("donor_id", user.id)

            .eq("status", "Accepted")

            .order("created_at", { ascending: false });


        if (error) {

            throw new Error(error.message);

        }


        if (!data || data.length === 0) {

            list.innerHTML = `

                <p class="empty">
                    No accepted requests waiting for pickup.
                </p>

            `;

            return;

        }


        list.innerHTML = data.map(request => `

            <article class="panel">

                <h3>Accepted Food Request</h3>


                ${
                    request.donations
                        ? `

                            ${
                                request.donations.image_url
                                    ? `

                                        <img
                                            src="${escapeHTML(request.donations.image_url)}"
                                            alt="${escapeHTML(request.donations.food_name)}">

                                    `
                                    : ""
                            }


                            <h4>
                                ${escapeHTML(request.donations.food_name)}
                            </h4>


                            <p>
                                <b>Category:</b>

                                ${escapeHTML(request.donations.category)}
                            </p>


                            <p>
                                <b>Food Type:</b>

                                ${escapeHTML(request.donations.food_type)}
                            </p>


                            <p>
                                <b>Quantity:</b>

                                ${escapeHTML(request.donations.quantity)}

                                ${escapeHTML(request.donations.unit)}
                            </p>


                            <p>
                                <b>Expiry:</b>

                                ${escapeHTML(formatDate(request.donations.expiry_at))}
                            </p>

                        `
                        : "<p>Donation details unavailable.</p>"
                }


                <hr>


                <h4>Receiver Details</h4>


                <p>
                    <b>Receiver Name:</b>

                    ${escapeHTML(request.receiver_name || "Not provided")}
                </p>


                <p>
                    <b>Collector Name:</b>

                    ${escapeHTML(request.collector_name || "Not provided")}
                </p>


                <p>
                    <b>Collector Address:</b>

                    ${escapeHTML(request.collector_address || "Not provided")}
                </p>


                <p>
                    <b>Collector Phone:</b>

                    ${escapeHTML(request.collector_phone || "Not provided")}
                </p>


                ${receiverLocationLink(request)}


                <hr>


                <p>
                    <b>Request Date:</b>

                    ${escapeHTML(formatDate(request.created_at))}
                </p>


                <p>
                    <b>Status:</b>

                    <span class="status">
                        Accepted – Awaiting Pickup
                    </span>
                </p>

            </article>

        `).join("");


    } catch (error) {

        console.error("Accepted Requests Error:", error);


        list.innerHTML = `

            <p class="message error">
                Unable to load accepted requests:
                ${escapeHTML(error.message)}
            </p>

        `;

    }

}


// ==========================================
// RECEIVED FOOD AND FEEDBACK
// ==========================================

async function receivedFoodFeedback() {

    const main = getContainer();

    if (!main) return;


    main.innerHTML = `

        <h1>⭐ Received Food & Feedback</h1>

        <p class="subtitle">
            View food collected by receivers and their feedback.
        </p>


        <div class="feature-content">

            <button
                class="back-btn"
                onclick="showDashboard()">

                ← Dashboard

            </button>


            <div id="receivedList" class="grid">

                <p class="empty">
                    Loading received food...
                </p>

            </div>

        </div>

    `;


    const list = document.getElementById("receivedList");


    try {

        const user = await getCurrentUser();


        const { data, error } = await supabase

            .from("food_requests")

            .select("*, donations(*)")

            .eq("donor_id", user.id)

            .eq("status", "Collected")

            .order("created_at", { ascending: false });


        if (error) {

            throw new Error(error.message);

        }


        if (!data || data.length === 0) {

            list.innerHTML = `

                <p class="empty">
                    No food has been collected by receivers yet.
                </p>

            `;

            return;

        }


        list.innerHTML = data.map(request => `

            <article class="panel">

                <h3>Food Successfully Collected</h3>


                ${
                    request.donations
                        ? `

                            ${
                                request.donations.image_url
                                    ? `

                                        <img
                                            src="${escapeHTML(request.donations.image_url)}"
                                            alt="${escapeHTML(request.donations.food_name)}">

                                    `
                                    : ""
                            }


                            <h4>
                                ${escapeHTML(request.donations.food_name)}
                            </h4>


                            <p>
                                <b>Quantity:</b>

                                ${escapeHTML(request.donations.quantity)}

                                ${escapeHTML(request.donations.unit)}
                            </p>

                        `
                        : "<p>Donation details unavailable.</p>"
                }


                <hr>


                <h4>Receiver Details</h4>


                <p>
                    <b>Receiver:</b>

                    ${escapeHTML(request.receiver_name || "Not provided")}
                </p>


                <p>
                    <b>Collector:</b>

                    ${escapeHTML(request.collector_name || "Not provided")}
                </p>


                <p>
                    <b>Collection Date:</b>

                    ${escapeHTML(formatDate(
                        request.feedback_at || request.created_at
                    ))}
                </p>


                <hr>


                <h4>Receiver Feedback</h4>


                <p>
                    <b>Rating:</b>

                    ${
                        request.rating != null
                            ? `${escapeHTML(request.rating)} / 5`
                            : "Not given"
                    }

                </p>


                <p>
                    <b>Feedback:</b>

                    ${escapeHTML(request.feedback || "No feedback provided")}
                </p>


                <p>
                    <b>Status:</b>

                    <span class="status">
                        Collected
                    </span>

                </p>

            </article>

        `).join("");


    } catch (error) {

        console.error("Received Food Error:", error);


        list.innerHTML = `

            <p class="message error">
                Unable to load received food:
                ${escapeHTML(error.message)}
            </p>

        `;

    }

}


// ==========================================
// FINAL FUNCTION CONNECTIONS
// ==========================================

window.goBack = goBack;

window.showDashboard = showDashboard;

window.donateFood = donateFood;

window.myDonations = myDonations;

window.foodRequests = foodRequests;

window.acceptedRequests = acceptedRequests;

window.receivedFoodFeedback = receivedFoodFeedback;

window.updateFoodRequest = updateFoodRequest;


// ==========================================
// STOP CAMERA WHEN LEAVING PAGE
// ==========================================

window.addEventListener("beforeunload", () => {

    stopCamera();

});
window.donateFood = donateFood;