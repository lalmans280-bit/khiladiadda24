<?php
session_start();

header('Content-Type: application/json; charset=utf-8');

function reply($data, $code = 200) {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

$data = json_decode(file_get_contents("php://input"), true);

$phone = trim($data['phone'] ?? '');
$username = trim($data['username'] ?? '');

if (!preg_match('/^[6-9][0-9]{9}$/', $phone)) {
    reply([
        "error" => "सही 10 अंकों का मोबाइल नंबर डालें।"
    ], 400);
}

$apiKey = trim((string) getenv('TWO_FACTOR_API_KEY'));
if ($apiKey === '') {
    reply(["error" => "2Factor API key configured nahi hai."], 503);
}

$otp = (string) random_int(1000, 9999);

$_SESSION['otp_phone'] = $phone;
$_SESSION['otp_code'] = $otp;
$_SESSION['otp_time'] = time();
$_SESSION['otp_username'] = $username;

$url = "https://2factor.in/API/V1/" . rawurlencode($apiKey)
    . "/SMS/" . rawurlencode($phone) . "/" . rawurlencode($otp);

$ch = curl_init($url);

curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPGET => true,
    CURLOPT_HTTPHEADER => [
        "Accept: application/json"
    ],
    CURLOPT_TIMEOUT => 30
]);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

curl_close($ch);

if ($response === false) {
    reply([
        "error" => "OTP server connection failed."
    ], 500);
}

$result = json_decode($response, true);
$providerStatus = is_array($result)
    ? strtolower((string) ($result['Status'] ?? $result['status'] ?? ''))
    : strtolower((string) (strtok(trim($response), '|') ?: ''));

if ($httpCode >= 200 && $httpCode < 300 && $providerStatus === 'success') {
    reply([
        "message" => "OTP आपके मोबाइल पर भेज दिया गया है।"
    ]);
}

reply([
    "error" => $httpCode === 401 || $httpCode === 403
        ? "2Factor API key reject ho gayi."
        : "2Factor OTP bhejne mein asafal raha.",
    "http_code" => $httpCode
], 503);
?>
