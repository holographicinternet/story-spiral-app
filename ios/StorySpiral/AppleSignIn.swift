import AuthenticationServices
import CryptoKit

/// Sign in with Apple. The page passes the token and nonce to Supabase, which checks them with Apple.
@MainActor
final class AppleSignIn: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var waiting: CheckedContinuation<[String: Any], Error>?
    private var window: UIWindow?
    private var nonce = ""

    func signIn(from window: UIWindow?) async throws -> [String: Any] {
        guard waiting == nil else { throw Trouble("Sign in is already open.") }
        self.window = window
        nonce = SymmetricKey(size: .bits256).withUnsafeBytes { $0.map { String(format: "%02x", $0) }.joined() }
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.fullName, .email]
        request.nonce = SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        return try await withCheckedThrowingContinuation { waiting = $0; controller.performRequests() }
    }
    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor { window ?? ASPresentationAnchor() }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        guard let id = authorization.credential as? ASAuthorizationAppleIDCredential, let data = id.identityToken, let token = String(data: data, encoding: .utf8) else {
            return finish(.failure(Trouble("Apple didn’t send an answer. Try again.")))
        }
        // the code lets the server revoke Sign in with Apple when an account is deleted
        let code = id.authorizationCode.flatMap { String(data: $0, encoding: .utf8) } ?? ""
        finish(.success(["token": token, "nonce": nonce, "name": id.fullName?.givenName ?? "", "code": code]))
    }
    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        finish(.failure((error as? ASAuthorizationError)?.code == .canceled ? Trouble("Cancelled") : error))
    }
    private func finish(_ result: Result<[String: Any], Error>) { let w = waiting; waiting = nil; w?.resume(with: result) }
}
