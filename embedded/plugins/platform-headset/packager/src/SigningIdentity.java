// Fixed JDK source launcher. Password/alias travel on stdin, never arguments or tool output.
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.Arrays;

class SigningIdentity {
    public static void main(String[] args) {
        char[] password = null;
        try {
            if (args.length == 3 && args[0].equals("publish")) {
                // No REPLACE_EXISTING: even an empty destination must fail. Both paths share a parent/filesystem.
                Path from = Path.of(args[1]), to = Path.of(args[2]);
                if (!from.getParent().equals(to.getParent())) System.exit(2);
                Files.move(from, to);
                return;
            }
            boolean signing = args.length == 4 && args[0].equals("sign");
            boolean certificate = args.length == 3 && args[0].equals("certificate");
            if (!signing && !certificate && (args.length != 2 || !args[0].equals("verify"))) System.exit(2);
            DataInputStream input = new DataInputStream(System.in);
            int length = input.readInt();
            if (length < 1 || length > 1024) System.exit(2);
            byte[] bytes = input.readNBytes(length);
            password = new String(bytes, java.nio.charset.StandardCharsets.UTF_8).toCharArray();
            Arrays.fill(bytes, (byte)0);
            int aliasLength = input.readInt();
            if (aliasLength < 1 || aliasLength > 64) System.exit(2);
            String alias = new String(input.readNBytes(aliasLength), java.nio.charset.StandardCharsets.UTF_8);
            KeyStore store = KeyStore.getInstance(new File(args[1]), password);
            Key key = store.getKey(alias, password);
            if (!(key instanceof PrivateKey)) System.exit(2);
            java.security.cert.Certificate cert = store.getCertificate(alias);
            String algorithm = switch (key.getAlgorithm()) {
                case "RSA" -> "SHA256withRSA";
                case "EC" -> "SHA256withECDSA";
                case "DSA" -> "SHA256withDSA";
                default -> throw new GeneralSecurityException();
            };
            byte[] challenge = new byte[32]; new SecureRandom().nextBytes(challenge);
            Signature signature = Signature.getInstance(algorithm);
            signature.initSign((PrivateKey)key); signature.update(challenge);
            byte[] proof = signature.sign();
            signature.initVerify(cert.getPublicKey()); signature.update(challenge);
            if (!signature.verify(proof)) System.exit(2);
            if (certificate) Files.write(Path.of(args[2]), cert.getEncoded(), StandardOpenOption.CREATE_NEW);
            if (signing) {
                // The provisioned signer library receives key objects in-process, never password arguments.
                // Reflection keeps verification usable with only the provisioned JDK, without the signer jar.
                var certificates = java.util.Arrays.asList(store.getCertificateChain(alias));
                Class<?> configBuilder = Class.forName("com.android.apksig.ApkSigner$SignerConfig$Builder");
                Object builder = configBuilder.getConstructor(String.class, PrivateKey.class, java.util.List.class)
                    .newInstance(alias, (PrivateKey)key, certificates);
                Object config = configBuilder.getMethod("build").invoke(builder);
                Class<?> apkBuilder = Class.forName("com.android.apksig.ApkSigner$Builder");
                Object apk = apkBuilder.getConstructor(java.util.List.class).newInstance(java.util.List.of(config));
                apkBuilder.getMethod("setInputApk", File.class).invoke(apk, new File(args[2]));
                apkBuilder.getMethod("setOutputApk", File.class).invoke(apk, new File(args[3]));
                Object signer = apkBuilder.getMethod("build").invoke(apk);
                signer.getClass().getMethod("sign").invoke(signer);
            }
        } catch (Exception ignored) {
            // Never print tool exceptions or credentials.
            System.exit(2);
        } finally {
            if (password != null) Arrays.fill(password, '\0');
        }
    }
}
