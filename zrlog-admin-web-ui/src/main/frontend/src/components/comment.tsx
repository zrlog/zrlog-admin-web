import IpAddress from "./common/IpAddress";
import { useAxiosBaseInstance } from "../base/AppBase";
import { useEffect } from "react";
import { getLabelValueSeparator, getRealRouteUrl, getRes } from "../utils/constants";
import BaseTable, { PageDataSource } from "../common/BaseTable";

import { removeBackgroundTaskByKey } from "../utils/background-task-store";
import ManagementPage from "../common/ManagementPage";
import { Link } from "react-router-dom";

const Comment = ({ data, offline, offlineData }: { data: PageDataSource; offline: boolean; offlineData?: boolean }) => {
    const axiosInstance = useAxiosBaseInstance();

    useEffect(() => {
        if (offline) {
            return;
        }
        axiosInstance
            .post("/api/admin/comment/readAll")
            .then(() => {
                removeBackgroundTaskByKey("server.comment.unread");
            })
            .catch(() => undefined);
    }, [axiosInstance, offline]);

    const renderArticleLink = (logId?: number) => {
        if (!logId || logId <= 0) {
            return null;
        }
        return <Link to={getRealRouteUrl(`/article-edit?id=${logId}`)}>{`${getRes().comment.article} #${logId}`}</Link>;
    };

    const renderCommentContent = (text: string, record: any) => {
        const res = getRes().comment;
        const name: string = record.userName?.trim() || getRes().index.board.guest;
        return (
            <div className="management-entry comment-entry">
                <span className="management-badge" aria-hidden>
                    {Array.from(name)[0]}
                </span>
                <div className="management-content">
                    <div className="comment-byline">
                        <strong className="management-name" title={res.nickName}>
                            {name}
                        </strong>
                        <span className="management-note">#{record.id}</span>
                        {record.commTime && <time title={res.date}>{record.commTime}</time>}
                    </div>
                    <div className="comment-text" role="group" aria-label={res.content}>
                        {text}
                    </div>
                    <div className="management-meta">
                        {renderArticleLink(record.logId)}
                        {record.userMail && <span>{record.userMail}</span>}
                        {record.userHome && (
                            <span>
                                {res.userHome}
                                {getLabelValueSeparator()}
                                {record.userHome}
                            </span>
                        )}
                        {record.userIp && (
                            <span>
                                {res.ip}
                                {getLabelValueSeparator()}
                                <IpAddress value={record.userIp} />
                            </span>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    return (
        <ManagementPage className="comment-page">
            <BaseTable
                showTotal
                defaultPageSize={10}
                offline={offline || !!offlineData}
                datasource={data}
                renderItem={(record) => renderCommentContent(record.userComment, record)}
                deleteApi="/api/admin/comment/delete"
            />
        </ManagementPage>
    );
};

export default Comment;
