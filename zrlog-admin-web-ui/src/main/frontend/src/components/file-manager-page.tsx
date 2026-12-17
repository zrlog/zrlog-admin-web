import { FunctionComponent } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { AdminCommonProps } from "../type";
import FileManager, { FileManagerData } from "./file-manager";

const FileManagerPage: FunctionComponent<AdminCommonProps<FileManagerData>> = ({ data }) => {
    const [params] = useSearchParams();
    // Keep the API root for directory discovery and the embedded picker.
    if (
        !params.has("path") &&
        !params.get("key") &&
        params.get("resourceType") !== "broken" &&
        data?.shortcuts?.some((item) => item.path === "/attached")
    ) {
        const next = new URLSearchParams(params);
        next.set("path", params.get("resourceType") === "external" ? "/external" : "/attached");
        return <Navigate replace to={{ search: next.toString() }} />;
    }
    return <FileManager data={data} style={{ height: "var(--admin-content-height)" }} />;
};

export default FileManagerPage;
