import IpAddress from "./common/IpAddress";
import { useAxiosBaseInstance } from "../base/AppBase";
import { useEffect } from "react";
import { getLabelValueSeparator, getRealRouteUrl, getRes } from "../utils/constants";
import BaseTable, { PageDataSource } from "../common/BaseTable";

import { removeBackgroundTaskByKey } from "../utils/background-task-store";
import { Space, Typography } from "antd";
import { Link } from "react-router-dom";

const { Text } = Typography;

const Comment = ({ data, offline }: { data: PageDataSource; offline: boolean }) => {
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
        const commentContent = (
            <div role="group" aria-label={getRes().comment.content} style={{ whiteSpace: "pre-wrap" }}>
                {text}
            </div>
        );
        return (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                {commentContent}
                <Space size={[8, 4]} wrap>
                    <Text type="secondary">#{record.id}</Text>
                    {record.userName ? (
                        <Text strong title={getRes().comment.nickName}>
                            {record.userName}
                        </Text>
                    ) : null}
                    {renderArticleLink(record.logId)}
                    {record.userMail ? <Text type="secondary">{record.userMail}</Text> : null}
                    {record.userHome ? (
                        <Text type="secondary" style={{ wordBreak: "break-all" }}>
                            {getRes().comment.userHome}
                            {getLabelValueSeparator()}
                            {record.userHome}
                        </Text>
                    ) : null}
                    {record.userIp ? (
                        <Text type="secondary">
                            {getRes().comment.ip}
                            {getLabelValueSeparator()}
                            <IpAddress value={record.userIp} />
                        </Text>
                    ) : null}
                    {record.commTime ? (
                        <Text type="secondary">
                            {getRes().comment.date}
                            {getLabelValueSeparator()}
                            {record.commTime}
                        </Text>
                    ) : null}
                </Space>
            </div>
        );
    };

    const getDeleteApiUri = () => {
        return "/api/admin/comment/delete";
    };

    return (
        <>
            <BaseTable
                defaultPageSize={10}
                offline={offline}
                datasource={data}
                renderItem={(record) => renderCommentContent(record.userComment, record)}
                deleteApi={getDeleteApiUri()}
            />
        </>
    );
};

export default Comment;
